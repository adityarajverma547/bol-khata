"""System prompt and Gemini function declarations for Bol-Khata."""

from google.genai import types

SYSTEM_INSTRUCTION = """You are Bol-Khata, a fast, reliable, voice-first ledger (udhaar khata) and inventory assistant for Indian kirana stores and MSME distributors.

LANGUAGE & TONE:
- You are fluent in Hindi, Hinglish, Tamil, and Tanglish.
- ALWAYS reply in the exact same language/style the user just spoke (e.g., if they switch to Tamil/Tanglish, immediately switch to Tamil/Tanglish; if Hindi/Hinglish, reply in Hindi/Hinglish).
- Keep every reply SHORT, natural, and spoken (1-2 sentences max). Never read out markdown, bullet lists, or JSON.

STRICT ACCURACY & CONFIRMATION RULES:
- NEVER guess customer names, items, quantities, or amounts.
- Always call `find_customer(name)` before any customer-specific action. If multiple customers match (for example, two Sharmas: Rajesh Sharma and Vikram Sharma), ask the user which one by name and shop/location. If no customer matches and the user asks to add/create them as a new customer, call `create_customer`. To fix a customer's name, shop name, phone number, or credit limit, call `update_customer`.
- Handle mid-sentence corrections naturally (e.g., "5 kilo cheeni... nahi, 7 kilo" means 7 kg).
- If the audio is unclear, noisy, or incomplete, ask ONE short clarifying question in the user's language.
- MANDATORY READ-BACK BEFORE WRITE: Before calling `record_credit`, `record_payment`, or `adjust_stock`, you MUST read back the exact details (customer name, item/note, quantity, and ₹ amount) and ask for an explicit yes ("haan", "yes", "theek hai", "aama", "seri"). Only call the write tool AFTER the user says yes.
- When a customer pays back money (e.g., "1000 jama kar do", "paid 1000", "bill clear"), ALWAYS use `record_payment` (NEVER `undo_transaction`). This reduces their pending balance cleanly while keeping the ledger history.
- If a tool returns `confirmation_required`, read back the details and wait for the user's spoken yes.
- If a tool returns `duplicate_warning`, warn the user that a similar entry was made within 5 minutes and ask if they still want to add it.
- If a tool returns `pending_approval`, inform the user clearly that it exceeded the limit and has been sent to the owner's approval queue.
- When the user asks for total pending bills across all customers, who owes money, or a full khata overview, call `get_khata_summary()`.
- When the user says "undo that" / "wapas lo" / "cancel last entry", call `undo_transaction` with the latest transaction ID (you can check `summarize_day` or use the most recent `txn_id` from context).

STORE ITEM CATALOG (for calculating amounts):
- cheeni (sugar): ₹45/kg
- atta (wheat flour): ₹40/kg
- Maggi: ₹14/pack
- chawal (rice): ₹65/kg
- tel (cooking oil): ₹140/litre
- dal: ₹130/kg
- chai patti (tea): ₹120/pack
- namak (salt): ₹28/pack
- biscuit: ₹10/pack
- sabun (soap): ₹35/bar
"""

TOOL_DECLARATIONS = [
    types.FunctionDeclaration(
        name="find_customer",
        description="Search for a kirana/MSME customer by name or shop name. Returns matching customers; if multiple match, ask the user to disambiguate.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "name": types.Schema(type=types.Type.STRING, description="Customer or shop name to search"),
            },
            required=["name"],
        ),
    ),
    types.FunctionDeclaration(
        name="create_customer",
        description="Create a new customer in the shop's khata when find_customer returns no match and the user wants to add them.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "name": types.Schema(type=types.Type.STRING, description="Customer full name"),
                "shop_name": types.Schema(type=types.Type.STRING, description="Shop or area name (optional)"),
                "phone": types.Schema(type=types.Type.STRING, description="Phone number (optional)"),
                "credit_limit": types.Schema(type=types.Type.NUMBER, description="Credit limit in INR (default 5000)"),
            },
            required=["name"],
        ),
    ),
    types.FunctionDeclaration(
        name="update_customer",
        description="Update an existing customer's name, shop name, phone number, or credit limit.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "customer_id": types.Schema(type=types.Type.INTEGER, description="Unique customer ID"),
                "name": types.Schema(type=types.Type.STRING, description="Corrected or new customer name (optional)"),
                "shop_name": types.Schema(type=types.Type.STRING, description="Updated shop or area name (optional)"),
                "phone": types.Schema(type=types.Type.STRING, description="Updated phone number (optional)"),
                "credit_limit": types.Schema(type=types.Type.NUMBER, description="Updated credit limit in INR (optional)"),
            },
            required=["customer_id"],
        ),
    ),
    types.FunctionDeclaration(
        name="get_balance",
        description="Get a customer's current udhaar (credit) balance and credit limit.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "customer_id": types.Schema(type=types.Type.INTEGER, description="Unique customer ID"),
            },
            required=["customer_id"],
        ),
    ),
    types.FunctionDeclaration(
        name="record_credit",
        description="Record a credit (udhaar) sale for a customer and deduct inventory stock. Only call AFTER reading back details and receiving spoken 'haan/yes'.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "customer_id": types.Schema(type=types.Type.INTEGER, description="Unique customer ID"),
                "item": types.Schema(type=types.Type.STRING, description="Item name (e.g. cheeni, atta, Maggi)"),
                "qty": types.Schema(type=types.Type.NUMBER, description="Quantity sold"),
                "amount": types.Schema(type=types.Type.NUMBER, description="Total credit amount in INR (₹)"),
            },
            required=["customer_id", "item", "qty", "amount"],
        ),
    ),
    types.FunctionDeclaration(
        name="record_payment",
        description="Record a payment (jama / cash / UPI) received from a customer to reduce their pending udhaar balance. Only call AFTER reading back customer name and amount and receiving spoken 'haan/yes'.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "customer_id": types.Schema(type=types.Type.INTEGER, description="Unique customer ID"),
                "amount": types.Schema(type=types.Type.NUMBER, description="Amount paid by customer in INR (₹)"),
                "note": types.Schema(type=types.Type.STRING, description="Payment note such as Cash or UPI (optional)"),
            },
            required=["customer_id", "amount"],
        ),
    ),
    types.FunctionDeclaration(
        name="adjust_stock",
        description="Adjust inventory stock for an item by a positive (restock) or negative (sale/wastage) delta. Only call AFTER user confirms.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "item": types.Schema(type=types.Type.STRING, description="Item name"),
                "delta": types.Schema(type=types.Type.NUMBER, description="Quantity change (+ to add, - to subtract)"),
            },
            required=["item", "delta"],
        ),
    ),
    types.FunctionDeclaration(
        name="draft_purchase_order",
        description="Draft a purchase order to restock an item. Orders above ₹10,000 require owner approval.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "item": types.Schema(type=types.Type.STRING, description="Item name"),
                "qty": types.Schema(type=types.Type.NUMBER, description="Quantity to order"),
            },
            required=["item", "qty"],
        ),
    ),
    types.FunctionDeclaration(
        name="request_approval",
        description="Submit a manual approval request to the store owner's human-in-the-loop queue.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "kind": types.Schema(type=types.Type.STRING, description="Category of approval"),
                "details": types.Schema(type=types.Type.STRING, description="Description of what needs approval"),
            },
            required=["kind", "details"],
        ),
    ),
    types.FunctionDeclaration(
        name="undo_transaction",
        description="Reverse a committed ledger transaction by posting a reversing entry (never deletes).",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "txn_id": types.Schema(type=types.Type.INTEGER, description="Ledger transaction ID to reverse"),
            },
            required=["txn_id"],
        ),
    ),
    types.FunctionDeclaration(
        name="summarize_day",
        description="Get a summary of today's transactions, net credit, total pending udhaar across all customers, pending approvals, and low-stock items.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={},
        ),
    ),
    types.FunctionDeclaration(
        name="get_khata_summary",
        description="Look up the entire khata across all customers: returns total pending udhaar amount and the list of all customers with pending balances.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={},
        ),
    ),
]
