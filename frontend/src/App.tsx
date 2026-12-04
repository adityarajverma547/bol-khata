import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./state/AppContext";
import { LandingPage } from "./pages/LandingPage";
import { SignInPage, SignUpPage } from "./pages/AuthPages";
import { DemoGuidePage } from "./pages/DemoGuidePage";
import { AppShell } from "./pages/AppShell";
import { HomePage } from "./pages/HomePage";
import { KhataPage } from "./pages/KhataPage";
import { CustomerKhataPage } from "./pages/CustomerKhataPage";
import { InventoryPage } from "./pages/InventoryPage";
import { ApprovalsPage } from "./pages/ApprovalsPage";
import { ActivityPage } from "./pages/ActivityPage";

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/demo" element={<DemoGuidePage />} />

          <Route path="/app" element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="khata" element={<KhataPage />} />
            <Route path="khata/:id" element={<CustomerKhataPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="approvals" element={<ApprovalsPage />} />
            <Route path="activity" element={<ActivityPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
