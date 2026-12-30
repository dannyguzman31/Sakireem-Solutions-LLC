// Visitor-facing details shared by the chat panel and the AI instructions.
export function contactOptions(widget) {
  const phone = typeof widget?.public_phone === "string" ? widget.public_phone.trim() : "";
  const digits = phone.replace(/\D/g, "");
  const dial = /^\+?[\d(). -]+$/.test(phone) && digits.length >= 7 && digits.length <= 15
    ? (phone.startsWith("+") ? "+" : "") + digits : null;
  const email = typeof widget?.public_email === "string" ? widget.public_email.trim() : "";
  return {
    phone: dial ? phone : null,
    dial,
    text: Boolean(dial) && widget.public_phone_sms === true,
    email: /^[^\s@,;<>?&"']+@[^\s@,;<>?&"']+\.[^\s@,;<>?&"']+$/.test(email) ? email : null
  };
}

const topics = [
  {
    match: /\b(hours|open|closed|horarios?|abiert[oa]s?|abrimos|cerrad[oa]s?|lunes|monday)\b/i,
    en: "What are your hours?", es: "¿Cuál es su horario?"
  },
  {
    match: /[$€]\s?\d|\b(prices?|pricing|costs?|precios?|cuesta|costos?)\b/i,
    en: "How much does it cost?", es: "¿Cuánto cuesta?"
  },
  {
    match: /\b(service areas?|areas? we serve|we serve|serving|zonas?|atendemos)\b/i,
    en: "What areas do you serve?", es: "¿Qué zonas atienden?"
  }
];

// Only suggest a question when the business has published something about that topic.
export function suggestedQuestions(language, text) {
  const spanish = language === "es";
  if (!text?.trim()) return [];
  return [
    spanish ? "¿Qué servicios ofrecen?" : "What services do you offer?",
    ...topics.filter(topic => topic.match.test(text)).map(topic => topic[spanish ? "es" : "en"])
  ];
}
