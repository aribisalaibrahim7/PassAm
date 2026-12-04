"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Key,
  Mail,
  Sparkles,
  LogIn,
  UserPlus,
  Info,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { setPassamCookie } from "@/utils/cookies";
import { EXAM_PREP_TARGETS, SECONDARY_CLASS_LEVELS } from "@/utils/constants";

export default function Login() {
  const [activeTab, setActiveTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [track, setTrack] = useState<"university" | "exam_prep">("university");
  const [schoolName, setSchoolName] = useState("");
  const [classLevel, setClassLevel] = useState("");
  const [targetExam, setTargetExam] = useState("");
  const [loading, setLoading] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);

  const supabase = createClient();
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const callbackMessage = params.get("message");
    // Initialize from the URL after hydration so server rendering stays deterministic.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tab === "register") setActiveTab("register");
    if (callbackMessage) {
      setMessage({ text: callbackMessage, type: "error" });
    }
  }, []);

  const handleDemoLogin = () => {
    setLoading(true);
    // Write demo session cookie via size-guarded utility (expires in 7 days)
    setPassamCookie("passam_demo_session", "true", 7);
    
    setMessage({
      text: "Launching Demo Student Portal...",
      type: "success"
    });

    setTimeout(() => {
      setLoading(false);
      router.push("/dashboard");
      // Refresh the page context
      setTimeout(() => {
        window.location.reload();
      }, 100);
    }, 1200);
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim();
    if (!normalizedEmail || (!isForgotPassword && !password)) return;

    if (!isForgotPassword && activeTab === "register" && password !== confirmPassword) {
      setMessage({ text: "Passwords do not match.", type: "error" });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const origin = window.location.origin;

      if (isForgotPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
        });

        if (error) {
          setMessage({ text: error.message, type: "error" });
        } else {
          setMessage({
            text: "If an account exists for this email, password reset instructions will arrive shortly.",
            type: "success",
          });
        }
      } else if (activeTab === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

        if (error) {
          const needsConfirmation =
            error.code === "email_not_confirmed" ||
            error.message.toLowerCase().includes("email not confirmed");
          if (needsConfirmation) {
            setConfirmationEmail(normalizedEmail);
            setMessage({
              text: "Please confirm your email address before signing in.",
              type: "info",
            });
          } else {
            setMessage({ text: error.message, type: "error" });
          }
        } else {
          setMessage({ text: "Success! Heading to dashboard...", type: "success" });
          setTimeout(() => {
            router.push("/dashboard");
            setTimeout(() => {
              window.location.reload();
            }, 100);
          }, 1000);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
            data: {
              name: name || "Student",
              track,
              university: schoolName.trim(),
              class_level: track === "exam_prep" ? classLevel : "",
              target_exam: track === "exam_prep" ? targetExam : "",
            }
          },
        });

        if (error) {
          setMessage({ text: error.message, type: "error" });
        } else {
          if (data.session) {
            setMessage({ text: "Account created successfully. Heading to dashboard...", type: "success" });
            setTimeout(() => {
              router.push("/dashboard");
              setTimeout(() => window.location.reload(), 100);
            }, 1000);
          } else {
            setConfirmationEmail(normalizedEmail);
            setMessage({
              text: "Check your email and confirm your address before signing in.",
              type: "info",
            });
          }
        }
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "An unexpected error occurred.";
      setMessage({ text: errMsg, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!confirmationEmail) return;

    setLoading(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: confirmationEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
      });

      setMessage(
        error
          ? { text: error.message, type: "error" }
          : { text: "A new confirmation email has been sent.", type: "success" }
      );
    } catch (err: unknown) {
      setMessage({
        text: err instanceof Error ? err.message : "Could not resend the confirmation email.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] p-4 md:p-8 relative">
      <Link
        href="/"
        className="absolute left-4 top-4 md:left-8 md:top-8 flex items-center gap-2 text-sm text-foreground/60 hover:text-foreground transition-colors group z-20"
      >
        <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" /> Back to Home
      </Link>

      <div className="w-full max-w-md animate-in fade-in slide-in-from-bottom-8 duration-500 z-10">
        <div className="text-center mb-8">
          <div className="inline-flex p-3 bg-primary/10 rounded-2xl text-primary glow-primary mb-4">
            <Sparkles size={28} className="animate-pulse" />
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-primary to-accent mb-2">
            PassAm Portal
          </h1>
          <p className="text-muted-foreground">For secondary school and university learners</p>
        </div>

        {/* Master Glass Card */}
        <div className="glass p-6 md:p-8 rounded-3xl border border-border shadow-2xl space-y-6 flex flex-col hover:border-primary/20 transition-all duration-300">
          
          {!isForgotPassword && (
            <>
              <button
                onClick={handleDemoLogin}
                disabled={loading}
                className="w-full py-4 px-4 bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 text-primary-foreground font-bold rounded-2xl flex items-center justify-center gap-3 transition-all hover:scale-[1.02] active:scale-95 shadow-lg shadow-primary/20 hover:shadow-primary/30 cursor-pointer disabled:opacity-50"
              >
                {loading && message?.text.includes("Launching") ? (
                  <Loader2 size={20} className="animate-spin" />
                ) : (
                  <Sparkles size={20} className="animate-bounce" />
                )}
                ⚡ Instant One-Tap Demo Login
              </button>

              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-border/50"></div>
                <span className="flex-shrink mx-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">or authenticate</span>
                <div className="flex-grow border-t border-border/50"></div>
              </div>

              <div className="grid grid-cols-2 p-1 bg-foreground/5 rounded-xl border border-border/50">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setConfirmationEmail(null);
                    setMessage(null);
                  }}
                  className={`py-2 text-sm font-semibold rounded-lg transition-all flex items-center justify-center gap-2 ${
                    activeTab === "login"
                      ? "bg-card text-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LogIn size={16} /> Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("register");
                    setConfirmationEmail(null);
                    setMessage(null);
                  }}
                  className={`py-2 text-sm font-semibold rounded-lg transition-all flex items-center justify-center gap-2 ${
                    activeTab === "register"
                      ? "bg-card text-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <UserPlus size={16} /> Register
                </button>
              </div>
            </>
          )}

          {/* Form */}
          <form onSubmit={handleAuth} className="space-y-4">
            {isForgotPassword && (
              <div className="space-y-1">
                <h2 className="text-lg font-bold">Reset your password</h2>
                <p className="text-xs text-muted-foreground">
                  Enter your account email and we&apos;ll send a reset link.
                </p>
              </div>
            )}
            
            {!isForgotPassword && activeTab === "register" && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground/80" htmlFor="name">
                    Full Name
                  </label>
                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                    placeholder="Adebayo Collins"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground/80" htmlFor="education-track">
                    Education level
                  </label>
                  <select
                    id="education-track"
                    value={track}
                    onChange={(e) => setTrack(e.target.value as "university" | "exam_prep")}
                    className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium text-foreground dark:bg-zinc-900"
                    required
                  >
                    <option value="university">University / tertiary</option>
                    <option value="exam_prep">Secondary school / exam preparation</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground/80" htmlFor="university">
                    {track === "university" ? "University / institution" : "School / institution"}
                  </label>
                  <input
                    id="university"
                    type="text"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                    placeholder={track === "university" ? "Your university or institution" : "Your secondary school"}
                    maxLength={160}
                    required
                  />
                </div>
                {track === "exam_prep" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground/80" htmlFor="class-level">
                        Class / year
                      </label>
                      <select
                        id="class-level"
                        value={classLevel}
                        onChange={(e) => setClassLevel(e.target.value)}
                        className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium text-foreground dark:bg-zinc-900"
                        required
                      >
                        <option value="">Choose your class or year</option>
                        {SECONDARY_CLASS_LEVELS.map((level) => (
                          <option key={level} value={level}>{level}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground/80" htmlFor="target-exam">
                        Main exam goal <span className="font-normal text-muted-foreground">(optional)</span>
                      </label>
                      <select
                        id="target-exam"
                        value={targetExam}
                        onChange={(e) => setTargetExam(e.target.value)}
                        className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium text-foreground dark:bg-zinc-900"
                      >
                        <option value="">Choose later</option>
                        {EXAM_PREP_TARGETS.map((exam) => (
                          <option key={exam} value={exam}>{exam}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80" htmlFor="email">
                Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail size={18} className="text-muted-foreground" />
                </div>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                />
              </div>
            </div>
            
            {!isForgotPassword && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground/80" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Key size={18} className="text-muted-foreground" />
                  </div>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-12 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                    placeholder="••••••••"
                    required
                    minLength={6}
                    maxLength={200}
                    autoComplete={activeTab === "register" ? "new-password" : "current-password"}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            {!isForgotPassword && activeTab === "register" && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground/80" htmlFor="confirm-password">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-4 pr-12 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
                    placeholder="Re-enter your password"
                    required
                    minLength={6}
                    maxLength={200}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    aria-pressed={showConfirmPassword}
                    onClick={() => setShowConfirmPassword((visible) => !visible)}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            {!isForgotPassword && activeTab === "login" && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(true);
                    setConfirmationEmail(null);
                    setMessage(null);
                  }}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {isForgotPassword && (
              <button
                type="button"
                onClick={() => {
                  setIsForgotPassword(false);
                  setMessage(null);
                }}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Back to sign in
              </button>
            )}

            {/* Notification Banner */}
            {message && (
              <div className={`p-4 rounded-xl border flex gap-3 items-start animate-in fade-in slide-in-from-top-2 duration-300 ${
                message.type === "success" 
                  ? "bg-green-500/10 border-green-500/20 text-green-500" 
                  : message.type === "error"
                  ? "bg-red-500/10 border-red-500/20 text-red-500"
                  : "bg-primary/10 border-primary/20 text-primary"
              }`}>
                {message.type === "success" && <CheckCircle2 size={18} className="mt-0.5 flex-shrink-0" />}
                {message.type === "error" && <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />}
                {message.type === "info" && <Info size={18} className="mt-0.5 flex-shrink-0" />}
                <div className="space-y-2">
                  <p className="text-xs font-semibold leading-normal">{message.text}</p>
                  {confirmationEmail && !isForgotPassword && (
                    <button
                      type="button"
                      onClick={() => void handleResendConfirmation()}
                      disabled={loading}
                      className="text-xs font-bold underline underline-offset-2 disabled:opacity-50"
                    >
                      Resend confirmation email
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-4 py-3 bg-foreground text-background font-bold rounded-xl hover:bg-foreground/90 active:scale-95 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading && !message?.text.includes("Launching") ? (
                <Loader2 size={16} className="animate-spin" />
              ) : isForgotPassword ? (
                "Send reset link"
              ) : activeTab === "login" ? (
                "Log In Account"
              ) : (
                "Create Account"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
