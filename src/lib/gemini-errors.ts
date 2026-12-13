type GeminiErrorPayload = {
  error?: {
    message?: unknown;
    status?: unknown;
    code?: unknown;
  };
};

function providerMessage(payload: unknown, apiKey: string) {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return "";
  const error = (payload as GeminiErrorPayload).error;
  if (!error || typeof error.message !== "string") return "";
  return error.message
    .replaceAll(apiKey, "[disembunyikan]")
    .replace(/\b(?:AIza|AQ)\.[A-Za-z0-9._-]{12,}\b/g, "[disembunyikan]")
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

export function getGeminiErrorMessage(status: number, payload: unknown, model: string, apiKey: string) {
  const detail = providerMessage(payload, apiKey);
  if (status === 401 || status === 403) {
    return "Google menolak API key. Pastikan GEMINI_API_KEY benar, belum dicabut, tidak dibatasi untuk API yang salah, dan Gemini API aktif pada proyek Google AI Studio.";
  }
  if (status === 404) {
    return `Model Gemini “${model}” tidak ditemukan atau tidak tersedia untuk API key ini. Periksa nama model pada GEMINI_MODEL.`;
  }
  if (status === 429) {
    return "Kuota atau batas permintaan Gemini tercapai. Periksa kuota dan billing proyek Google AI Studio, lalu coba lagi nanti.";
  }
  if (status === 400) {
    return detail
      ? `Gemini menolak isi permintaan: ${detail}`
      : "Gemini menolak format permintaan. Pastikan model yang dikonfigurasi mendukung generateContent.";
  }
  if (status >= 500) {
    return "Layanan Gemini sedang mengalami gangguan. Coba lagi beberapa saat.";
  }
  return detail ? `Gemini mengembalikan HTTP ${status}: ${detail}` : `Gemini mengembalikan HTTP ${status}. Periksa konfigurasi API dan model.`;
}
