import React from "react";
import LogoImage from "@/assets/SecutelLogo.png";

export default function SecutelLogo({
  className = "h-8",
  showWordmark = false,
}) {
  return (
    <img
      src={LogoImage}
      alt="Secutel Technologies"
      className={className}
    />
  );
}