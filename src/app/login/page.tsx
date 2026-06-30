import { LoginForm } from "./LoginForm";

// Must stay dynamic — this page receives the login form's POST submission
// (Server Action no-JS fallback). If Next prerenders it as static, Vercel's
// edge cache serves it directly and rejects the POST with 405 before it
// ever reaches the server action.
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm />;
}
