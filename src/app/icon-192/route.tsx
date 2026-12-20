import { ImageResponse } from "next/og";
import { FinoraPwaIcon } from "@/lib/finora-pwa-icon";

export function GET() {
  return new ImageResponse(<FinoraPwaIcon size={192}/>, { width: 192, height: 192 });
}
