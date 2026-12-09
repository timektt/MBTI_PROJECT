import type { NextApiResponse } from "next";
import cloudReadiness from "@/data/runtime/cloud-runtime-readiness.json";

export const ACCOUNT_RUNTIME_STATUS = "held" as const;

export function isCloudApiReady() {
  return process.env.NEXT_PUBLIC_MBTI_ASSESSMENT_RUNTIME === "cloud" &&
    cloudReadiness.implemented && cloudReadiness.status === "ready";
}

export function sendAccountRuntimeHeld(response: NextApiResponse) {
  return response.status(503).json({
    code: "account_runtime_held",
    error: "Account services are not available while MBTI Z runs guest-first.",
  });
}
