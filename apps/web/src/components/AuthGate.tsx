import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EDITION, STATIC } from "../mode";
import { ApiError, AUTH_REQUIRED, authStatus, login, type AuthStatus } from "../system/api";

const AuthContext = createContext<{ status: AuthStatus; setStatus: (s: AuthStatus) => void }>({
  status: { passwordSet: false, loggedIn: true },
  setStatus: () => {},
});
export const useAuth = () => useContext(AuthContext);

/** Shows the login screen instead of the app while a password is set and this browser is not logged in. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | undefined>(STATIC ? { passwordSet: false, loggedIn: true } : undefined);

  useEffect(() => {
    if (STATIC) return;
    // Without a reachable server (e.g. the plain web build) the app still works locally.
    authStatus().then(setStatus, () => setStatus({ passwordSet: false, loggedIn: true }));
    const onLogout = () => setStatus((s) => (s ? { ...s, loggedIn: false } : s));
    window.addEventListener(AUTH_REQUIRED, onLogout);
    return () => window.removeEventListener(AUTH_REQUIRED, onLogout);
  }, []);

  if (!status) return null;
  if (status.damaged && !status.loggedIn) return <DamagedScreen />;
  if (status.passwordSet && !status.loggedIn) return <LoginScreen onDone={setStatus} />;
  return <AuthContext.Provider value={{ status, setStatus }}>{children}</AuthContext.Provider>;
}

/** No password can be checked: only someone at the server can go on. */
function DamagedScreen() {
  const { t } = useTranslation();
  return (
    <div className="login">
      <div className="login-card" role="alert" data-testid="settings-damaged">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />
          <h1>
            Partailor <span className="edition">{EDITION}</span>
          </h1>
        </div>
        <p>{t("auth.damaged")}</p>
        <p className="muted">{t("auth.damagedFix")}</p>
        <button className="primary" onClick={() => window.location.reload()}>{t("auth.damagedRetry")}</button>
      </div>
    </div>
  );
}

function LoginScreen({ onDone }: { onDone: (s: AuthStatus) => void }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onDone(await login(password));
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "network";
      setError(code === "too_many_attempts" ? t("auth.tooMany", { seconds: (err as ApiError).body.retryInSeconds }) : code === "wrong_password" ? t("auth.wrong") : t("auth.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />
          <h1>
            Partailor <span className="edition">{EDITION}</span>
          </h1>
        </div>
        <label className="field">
          {t("auth.password")}
          <input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="chat-note error">{error}</p>}
        <button className="primary" disabled={!password || busy}>{t("auth.login")}</button>
        <p className="muted">{t("auth.forgot")}</p>
      </form>
    </div>
  );
}
