import { ImageResponse } from "next/og";
import { FinoraPwaIcon } from "@/lib/finora-pwa-icon";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";
export const alt = "Finora";

export default function Icon() {
  return new ImageResponse(<FinoraPwaIcon size={size.width}/>, size);
}
