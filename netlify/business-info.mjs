// Turns the hours, prices and FAQs a business keeps up to date into facts for the assistant.
const days = [["mon","Monday"],["tue","Tuesday"],["wed","Wednesday"],["thu","Thursday"],["fri","Friday"],["sat","Saturday"],["sun","Sunday"]];
const list = value => Array.isArray(value) ? value : [];

function clock(time) {
  if (time === "24:00") return "midnight";
  const [hours,minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2,"0")} ${hours < 12 ? "AM" : "PM"}`;
}

function describe(periods) {
  if (!periods.length) return "Closed";
  return periods.map(({open,close}) => open === "00:00" && close === "24:00" ? "Open 24 hours"
    : `${clock(open)} to ${clock(close)}${close < open ? " the next morning" : ""}`).join(" and ");
}

function dateIn(timezone, now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"})
    .formatToParts(now).map(part => [part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const longDate = date => new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"long",year:"numeric",month:"long",day:"numeric"})
  .format(new Date(`${date}T12:00:00Z`));

export function businessFacts(info, now = new Date()) {
  if (!info || typeof info !== "object") return "";
  const sections = [];
  const hours = [];
  if (info.days) hours.push(...days.map(([key,label]) => `${label}: ${describe(list(info.days[key]))}`));
  if (info.timezone) {
    const today = dateIn(info.timezone,now);
    const special = list(info.special).filter(item => item.date >= today);
    if (special.length) hours.push("Special dates, which replace the weekly hours:",
      ...special.map(item => `${longDate(item.date)}${item.label ? ` (${item.label})` : ""}: ${describe(list(item.periods))}`));
  }
  if (info.hours_note) hours.push(`Note: ${info.hours_note}`);
  if (hours.length) {
    const local = info.timezone ? ` (local time at the business is now ${new Intl.DateTimeFormat("en-US",
      {timeZone:info.timezone,dateStyle:"full",timeStyle:"short"}).format(now)})` : "";
    sections.push(`Hours${local}:\n${hours.join("\n")}`);
  }
  const prices = list(info.prices);
  if (prices.length) sections.push(`Prices:\n${prices.map(item => `${item.name}: ${item.price}${item.note ? ` (${item.note})` : ""}`).join("\n")}`);
  const faqs = list(info.faqs);
  if (faqs.length) sections.push(`Common questions:\n${faqs.map(item => `Q: ${item.question}\nA: ${item.answer}`).join("\n")}`);
  return sections.join("\n\n");
}
