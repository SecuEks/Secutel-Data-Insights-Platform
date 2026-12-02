import { Link, useSearchParams } from "react-router-dom";

import { AlertTriangle } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get("token");

  return (
    <AuthLayout
      icon={AlertTriangle}
      title={resetToken ? "Password reset unavailable" : "Invalid reset link"}
      subtitle="Self-service password reset is not configured"
      footer={
        <Link to="/login" className="text-primary font-medium hover:underline">
          Back to log in
        </Link>
      }
    >
      <p className="text-sm text-foreground text-center">
        Contact your system administrator to reset your password.
      </p>
    </AuthLayout>
  );
}
