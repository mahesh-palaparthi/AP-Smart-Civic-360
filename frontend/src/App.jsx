import { AppProvider, useApp } from "./context/AppContext";
import { AdminPortal } from "./pages/admin/AdminPortal";
import { CitizenPortal } from "./pages/citizen/CitizenPortal";
import { OfficerPortal } from "./pages/officer/OfficerPortal";
import { WelcomePage } from "./pages/welcome/WelcomePage";

function ActivePortal() {
  const { profile } = useApp();
  if (!profile) return <WelcomePage />;
  if (profile.role === "officer") return <OfficerPortal />;
  if (profile.role === "administrator") return <AdminPortal />;
  return <CitizenPortal />;
}

export default function App() {
  return (
    <AppProvider>
      <ActivePortal />
    </AppProvider>
  );
}
