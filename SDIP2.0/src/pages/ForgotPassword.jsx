import { Link } from "react-router-dom";

import { ArrowLeft, Mail } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

export default function ForgotPassword() {
  return (
    <AuthLayout
      icon={Mail}
      title="Password reset unavailable"
      subtitle="Self-service password reset is not configured"
      footer={
        <Link to="/login" className="text-primary font-medium hover:underline">
          <ArrowLeft className="w-3 h-3 inline mr-1" />Back to log in
        </Link>
      }
    >
      <p className="text-sm text-foreground text-center">
        Contact your system administrator to reset your password.
      </p>
    </AuthLayout>
  );
}
