"""Gemini Live API bidirectional WebSocket proxy (multi-tenant, rate-limited)."""

from __future__ import annotations

import asyncio
import base64
import json
import time
from typing import Any, Awaitable, Callable

from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.config import (
    GEMINI_API_KEY,
    GEMINI_LIVE_MODEL,
    GEMINI_VOICE_NAME,
    WS_MAX_MESSAGES_PER_MINUTE,
)
from app.database import SessionLocal
from app.prompts import SYSTEM_INSTRUCTION, TOOL_DECLARATIONS
from app.rules import SessionGate
from app.tools import execute_tool


class LiveProxySession:
    """Manages one browser WebSocket <-> Gemini Live API session scoped to a shop."""

    def __init__(
        self,
        websocket: WebSocket,
        shop_id: int,
        on_state_change: Callable[[int], Awaitable[None]],
    ) -> None:
        self.ws = websocket
        self.shop_id = shop_id
        self.on_state_change = on_state_change
        self.gate = SessionGate()
        self.session: Any = None
        self._closed = False
        self._speech_end_ts: float | None = None
        self._awaiting_first_audio = False
        self._last_source = "voice"
        self._last_user_transcript = ""
        self._msg_window_start = time.monotonic()
        self._msg_count = 0

    def _check_rate_limit(self) -> bool:
        now = time.monotonic()
        if now - self._msg_window_start >= 60.0:
            self._msg_window_start = now
            self._msg_count = 0
        self._msg_count += 1
        return self._msg_count <= WS_MAX_MESSAGES_PER_MINUTE

    async def send_json(self, payload: dict[str, Any]) -> None:
        if self._closed:
            return
        try:
            await self.ws.send_text(json.dumps(payload))
        except Exception:
            self._closed = True

    async def notify_approval_outcome(self, approval_id: int, decision: str, summary: str) -> None:
        if self.session is None or self._closed:
            return
        prompt_text = (
            f"[OWNER DECISION] Approval #{approval_id} was {decision}. {summary} "
            "Announce this outcome briefly by voice in the user's language."
        )
        try:
            await self.session.send_client_content(
                turns={"role": "user", "parts": [{"text": prompt_text}]},
                turn_complete=True,
            )
        except Exception as exc:
            await self.send_json({"type": "error", "message": f"Failed to announce approval: {exc}"})

    async def run(self) -> None:
        if not GEMINI_API_KEY:
            await self.send_json(
                {
                    "type": "error",
                    "code": "MISSING_API_KEY",
                    "message": "GEMINI_API_KEY is not set. Add it to .env to enable live voice.",
                }
            )
            try:
                while True:
                    msg = await self.ws.receive()
                    if msg.get("type") == "websocket.disconnect":
                        self._closed = True
                        break
            except WebSocketDisconnect:
                self._closed = True
            return

        client = genai.Client(
            api_key=GEMINI_API_KEY,
            http_options={"api_version": "v1beta"},
        )
        config = types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            system_instruction=types.Content(parts=[types.Part(text=SYSTEM_INSTRUCTION)]),
            tools=[types.Tool(function_declarations=TOOL_DECLARATIONS)],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=GEMINI_VOICE_NAME)
                )
            ),
            input_audio_transcription=types.AudioTranscriptionConfig(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_HIGH,
                    silence_duration_ms=300,
                    prefix_padding_ms=100,
                )
            ),
        )

        try:
            async with client.aio.live.connect(model=GEMINI_LIVE_MODEL, config=config) as session:
                self.session = session
                await self.send_json({"type": "status", "state": "connected", "model": GEMINI_LIVE_MODEL})

                recv_task = asyncio.create_task(self._browser_to_gemini())
                send_task = asyncio.create_task(self._gemini_to_browser())
                done, pending = await asyncio.wait(
                    [recv_task, send_task],
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in pending:
                    task.cancel()
                for task in done:
                    exc = task.exception()
                    if exc and not isinstance(exc, WebSocketDisconnect):
                        await self.send_json({"type": "error", "message": str(exc)})
        except WebSocketDisconnect:
            self._closed = True
        except Exception as exc:
            await self.send_json(
                {
                    "type": "error",
                    "code": "GEMINI_LIVE_ERROR",
                    "message": f"Gemini Live API error: {exc}",
                }
            )
        finally:
            self._closed = True
            self.session = None

    async def _browser_to_gemini(self) -> None:
        while not self._closed:
            msg = await self.ws.receive()
            if msg["type"] == "websocket.disconnect":
                raise WebSocketDisconnect()

            if not self._check_rate_limit():
                await self.send_json(
                    {"type": "error", "code": "RATE_LIMIT", "message": "Voice rate limit exceeded. Slow down."}
                )
                continue

            if "bytes" in msg and msg["bytes"] is not None:
                self._last_source = "voice"
                pcm_bytes = msg["bytes"]
                self._speech_end_ts = time.perf_counter()
                self._awaiting_first_audio = True
                await self.session.send_realtime_input(
                    audio=types.Blob(data=pcm_bytes, mime_type="audio/pcm;rate=16000")
                )
            elif "text" in msg and msg["text"]:
                data = json.loads(msg["text"])
                msg_type = data.get("type")
                if msg_type == "speech_end":
                    self._speech_end_ts = time.perf_counter()
                    self._awaiting_first_audio = True
                elif msg_type == "text_turn":
                    text = str(data.get("text", "")).strip()
                    if text:
                        self._last_source = "chat"
                        self._last_user_transcript = text
                        self.gate.grant_from_utterance(text)
                        self._speech_end_ts = time.perf_counter()
                        self._awaiting_first_audio = True
                        await self.send_json({"type": "transcript", "speaker": "user", "text": text})
                        await self.session.send_client_content(
                            turns={"role": "user", "parts": [{"text": text}]},
                            turn_complete=True,
                        )

    async def _gemini_to_browser(self) -> None:
        while not self._closed:
            has_data = False
            async for response in self.session.receive():
                has_data = True
                if self._closed:
                    break

                server_content = getattr(response, "server_content", None)
                if server_content:
                    if getattr(server_content, "interrupted", False):
                        self._awaiting_first_audio = False
                        await self.send_json({"type": "interrupted"})

                    in_tx = getattr(server_content, "input_transcription", None)
                    if in_tx and getattr(in_tx, "text", None):
                        tx_text = in_tx.text
                        self._last_source = "voice"
                        self._last_user_transcript = (self._last_user_transcript + " " + tx_text).strip()[-400:]
                        self.gate.grant_from_utterance(tx_text)
                        self._speech_end_ts = time.perf_counter()
                        self._awaiting_first_audio = True
                        await self.send_json({"type": "transcript", "speaker": "user", "text": tx_text})

                    out_tx = getattr(server_content, "output_transcription", None)
                    if out_tx and getattr(out_tx, "text", None):
                        await self.send_json({"type": "transcript", "speaker": "agent", "text": out_tx.text})

                    model_turn = getattr(server_content, "model_turn", None)
                    if model_turn and getattr(model_turn, "parts", None):
                        for part in model_turn.parts:
                            inline = getattr(part, "inline_data", None)
                            if inline and getattr(inline, "data", None):
                                if self._awaiting_first_audio and self._speech_end_ts is not None:
                                    latency_ms = round((time.perf_counter() - self._speech_end_ts) * 1000, 1)
                                    self._awaiting_first_audio = False
                                    await self.send_json({"type": "latency", "latency_ms": latency_ms})
                                b64 = base64.b64encode(inline.data).decode("ascii")
                                await self.send_json({"type": "audio", "data": b64, "sample_rate": 24000})
                            elif getattr(part, "text", None):
                                await self.send_json({"type": "transcript", "speaker": "agent", "text": part.text})

                    if getattr(server_content, "turn_complete", False):
                        self._awaiting_first_audio = False
                        await self.send_json({"type": "turn_complete"})

                tool_call = getattr(response, "tool_call", None)
                if tool_call and getattr(tool_call, "function_calls", None):
                    fn_responses = []
                    db = SessionLocal()
                    try:
                        for call in tool_call.function_calls:
                            args = dict(call.args) if call.args else {}
                            result, log_entry = execute_tool(
                                db=db,
                                shop_id=self.shop_id,
                                gate=self.gate,
                                tool_name=call.name,
                                args=args,
                                source=self._last_source,
                                transcript=self._last_user_transcript,
                            )
                            await self.send_json({"type": "action", "action": log_entry})
                            fn_responses.append(
                                types.FunctionResponse(
                                    name=call.name,
                                    response=result,
                                    id=call.id,
                                )
                            )
                    finally:
                        db.close()

                    await self.session.send_tool_response(function_responses=fn_responses)
                    asyncio.create_task(self.on_state_change(self.shop_id))
            if not has_data:
                await asyncio.sleep(0.05)
