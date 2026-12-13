import { ArcherLogo } from "@/components/ArcherLogo";
import { SignIn } from "@clerk/nextjs";

// Login methods (GitHub, etc.) are configured in the Clerk dashboard under
// SSO connections, not in code — Clerk's <SignIn /> renders whatever is enabled.
export default function SignInPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-6 py-12">
      <div className="flex flex-col items-center">
        <div className="flex items-center gap-3">
          <ArcherLogo className="text-[30px]" />
        </div>
        <p className="pb-8 pt-3 text-base text-ink-2">
          Draw your architecture. Hand it to an agent.
        </p>
        <SignIn forceRedirectUrl="/" />
      </div>
    </div>
  );
}
