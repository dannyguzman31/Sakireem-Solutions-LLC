const params = new URLSearchParams(location.search);
const managed = document.body.dataset.managedWidget ? JSON.parse(document.body.dataset.managedWidget) : null;
const language = (managed?.language || params.get("lang")) === "es" ? "es" : "en";
document.documentElement.lang = language;

const translations = {
  en: {
    preview: "Preview · FAQ replies",
    ai: "Preview · AI replies",
    live: "AI assistant",
    limit: "Chat is busy right now. Please try later or contact the business directly.",
    paused: "This assistant is currently paused. Please contact the business directly.",
    monthly: "This assistant has reached its monthly conversation allowance. Please contact the business directly.",
    conversationLimit: "This conversation has reached its message limit. Please contact the business directly.",
    pending: "Your previous request is still processing. Please try again shortly.",
    code: "Preview access code",
    invalidCode: "Enter the correct preview access code and try again.",
    failed: "I couldn’t get an AI reply. Try again or contact the business directly.",
    unavailable: "This chat preview is unavailable.",
    fallback: "I don’t have an answer for that question. Please contact the business directly.",
    welcome: name => `Hello, welcome to ${name}.`,
    offerHelp: "How can I assist you today?",
    typing: "Assistant is typing.",
    justNow: "Just now",
    placeholder: "Type a question",
    send: "Send",
    conversation: "Conversation",
    contact: "Contact options",
    questions: "Suggested questions",
    contactPage: "Contact page",
    switchLanguage: "Español"
  },
  es: {
    preview: "Vista previa · Preguntas frecuentes",
    ai: "Vista previa · Respuestas con IA",
    live: "Asistente con IA",
    limit: "El chat está ocupado. Intenta más tarde o comunícate directamente con la empresa.",
    paused: "Este asistente está pausado. Comunícate directamente con la empresa.",
    monthly: "Este asistente alcanzó su límite mensual de conversaciones. Comunícate directamente con la empresa.",
    conversationLimit: "Esta conversación alcanzó su límite de mensajes. Comunícate directamente con la empresa.",
    pending: "Tu solicitud anterior sigue en proceso. Intenta de nuevo en un momento.",
    code: "Código de acceso a la vista previa",
    invalidCode: "Verifica el código de acceso e inténtalo de nuevo.",
    failed: "No pude obtener una respuesta de la IA. Intenta de nuevo o comunícate directamente con la empresa.",
    unavailable: "Esta vista previa del chat no está disponible.",
    fallback: "No tengo una respuesta para esa pregunta. Comunícate directamente con la empresa.",
    welcome: name => `Hola, te damos la bienvenida a ${name}.`,
    offerHelp: "¿En qué puedo ayudarte hoy?",
    typing: "El asistente está escribiendo.",
    justNow: "Ahora mismo",
    placeholder: "Escribe una pregunta",
    send: "Enviar",
    conversation: "Conversación",
    contact: "Opciones de contacto",
    questions: "Preguntas sugeridas",
    contactPage: "Página de contacto",
    switchLanguage: "English"
  }
};

const copy = translations[language];
const messages = document.getElementById("messages");
const actions = document.getElementById("actions");
const form = document.getElementById("message-form");
const field = document.getElementById("message");
const send = document.getElementById("send");
const publicMode = managed?.publicMode ?? location.pathname.endsWith("/panel-public.html");
const hosted = !publicMode && params.get("preview") === "hosted";
const aiEnabled = publicMode || hosted || (["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "8000");
const codeField = document.getElementById("preview-code");
codeField.hidden = !hosted;
codeField.required = hosted;
codeField.placeholder = copy.code;
codeField.setAttribute("aria-label", copy.code);
let previewCode = "";
const HISTORY_LIMIT = 12;
const history = [];
let questions = document.getElementById("questions");
if (!questions) {
  questions = document.createElement("div");
  questions.id = "questions";
  form.before(questions);
}
questions.setAttribute("role", "group");
questions.setAttribute("aria-label", copy.questions);
messages.setAttribute("aria-label", copy.conversation);
actions.setAttribute("aria-label", copy.contact);
field.placeholder = copy.placeholder;
field.setAttribute("aria-label", copy.placeholder);
send.setAttribute("aria-label", copy.send);
send.title = copy.send;
send.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
function syncSendButton() {
  send.hidden = !field.value.trim();
}
field.addEventListener("input", syncSendButton);
syncSendButton();
document.getElementById("preview").textContent = publicMode ? copy.live : (aiEnabled ? copy.ai : copy.preview);

const parentOrigin = window.parent === window ? null
  : document.body.dataset.parentOrigin || params.get("parentOrigin");

function messageBubble(text, visitor = false) {
  const bubble = document.createElement("p");
  bubble.className = visitor ? "message visitor" : "message";
  if (visitor) bubble.textContent = text;
  else bubble.append(linkedText(text));
  return bubble;
}

// Turns web addresses, emails and phone numbers into links. Everything else stays plain text.
const linkPattern = /\[([^\]\n]{1,120})\]\((https?:\/\/[^\s()]+)\)|(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?<![\d.\/-])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\d-])|(?<![\d+])\+\d[\d ().-]{6,17}\d)/g;

function linkedText(text) {
  const result = document.createDocumentFragment();
  let position = 0;
  for (const match of text.matchAll(linkPattern)) {
    let [found, label, labelledUrl, url, email, phone] = match;
    if (url) {
      url = url.replace(/[.,;:!?'*\]]+$/, "");
      if (!url.includes("(")) url = url.replace(/\)+[.,;:!?]*$/, "");
      found = url;
    }
    const link = document.createElement("a");
    link.textContent = label || found;
    if (phone) link.href = "tel:" + phone.replace(/[^\d+]/g, "");
    else if (email) link.href = "mailto:" + email;
    else {
      let target;
      try { target = new URL(labelledUrl || (/^www\./i.test(url) ? "https://" + url : url)); } catch { continue; }
      link.href = target.href;
      // Pages on the business's own site open in the same tab, where the chat carries on.
      const sameSite = parentOrigin && target.origin === parentOrigin;
      link.target = sameSite ? "_top" : "_blank";
      link.rel = sameSite ? "noreferrer" : "noopener noreferrer";
    }
    result.append(text.slice(position, match.index), link);
    position = match.index + found.length;
  }
  result.append(text.slice(position));
  return result;
}

function appendMessage(text, visitor = false) {
  messages.append(messageBubble(text, visitor));
  messages.scrollTop = messages.scrollHeight;
}

const relativeTime = new Intl.RelativeTimeFormat(language, {numeric:"always"});
const exactTime = new Intl.DateTimeFormat(language, {dateStyle:"medium",timeStyle:"short"});
let timestampTimer;

function updateTimestamp(timestamp, now) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(timestamp.dateTime)) / 60000));
  const text = minutes < 1 ? copy.justNow
    : minutes < 60 ? relativeTime.format(-minutes, "minute")
    : minutes < 1440 ? relativeTime.format(-Math.floor(minutes / 60), "hour")
    : relativeTime.format(-Math.floor(minutes / 1440), "day");
  if (timestamp.textContent !== text) timestamp.textContent = text;
}

function appendReply(text, typingBubble, now = new Date()) {
  const turn = document.createElement("div");
  turn.className = "assistant-turn";
  const timestamp = document.createElement("time");
  timestamp.className = "reply-time";
  timestamp.dateTime = now.toISOString();
  timestamp.title = exactTime.format(now);
  timestamp.setAttribute("aria-live", "off");
  updateTimestamp(timestamp, Date.now());
  turn.append(messageBubble(text), timestamp);
  if (typingBubble) typingBubble.replaceWith(turn);
  else messages.append(turn);
  messages.scrollTop = messages.scrollHeight;
  timestampTimer ??= window.setInterval(() => {
    const now = Date.now();
    for (const stamp of messages.querySelectorAll(".reply-time")) updateTimestamp(stamp, now);
  }, 15000);
  return turn;
}

// Gives the visitor a way to reach the business whenever the assistant cannot help.
function addContactOptions(turn) {
  const links = [...document.querySelectorAll("#contact a")].map(link => link.cloneNode(true));
  if (managed?.contactUrl) {
    const link = document.createElement("a");
    link.href = managed.contactUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = copy.contactPage;
    links.push(link);
  }
  if (!links.length) return;
  const row = document.createElement("div");
  row.className = "contact-links";
  row.append(...links);
  turn.append(row);
  messages.scrollTop = messages.scrollHeight;
}

function showTyping() {
  const bubble = document.createElement("p");
  bubble.className = "message typing";
  bubble.setAttribute("aria-label", copy.typing);
  bubble.setAttribute("role", "status");
  bubble.innerHTML = '<span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span>';
  messages.append(bubble);
  messages.scrollTop = messages.scrollHeight;
  return bubble;
}

function normalize(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

async function start() {
  const id = params.get("bot") || "";
  if (id.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("Invalid bot ID");
  let bot = managed;
  if (!bot) {
    const response = await fetch(`bots/${id}.json`);
    if (!response.ok) throw new Error("Bot unavailable");
    bot = await response.json();
  }
  const content = managed ? {actions:[]} : bot[language];
  const sessionKey = `sakireem-chat-session:${id}:${publicMode ? "public" : "preview"}`;
  // The chat follows the visitor between pages of the same site. It lasts as long as the
  // browser tab, or 30 idle minutes, which is also when the server ends a conversation.
  const idleLimit = 30 * 60000;
  let conversationId = null;
  let turns = [];
  // Null until the chat offers its contact form, then "open" until it is sent or declined.
  let leadOffer = null;
  let leadOfferCard = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
    if (saved && Date.now() - saved.at < idleLimit) {
      const isText = value => typeof value === "string" && value;
      const savedTurns = Array.isArray(saved.turns) ? saved.turns.filter(turn => isText(turn?.text) && Number.isFinite(turn.at)) : [];
      const savedHistory = Array.isArray(saved.history) ? saved.history.filter(entry =>
        ["user", "assistant"].includes(entry?.role) && isText(entry.content)) : [];
      conversationId = saved.id || null;
      turns = savedTurns;
      if (["open", "closed"].includes(saved.leadOffer)) leadOffer = saved.leadOffer;
      history.push(...savedHistory.slice(-HISTORY_LIMIT));
    }
  } catch {}
  function saveChat() {
    turns = turns.slice(-60);
    try { sessionStorage.setItem(sessionKey, JSON.stringify({id:conversationId, at:Date.now(), turns, history, leadOffer})); } catch {}
  }
  function rememberTurn(text, visitor = false) {
    turns.push({text, visitor, at:Date.now()});
    saveChat();
  }
  function rememberSession(id) {
    if (!id) return;
    conversationId = id;
    saveChat();
  }

  function requestSent(text) {
    closeLeadOffer();
    rememberTurn(text);
  }
  function closeLeadOffer() {
    leadOffer = "closed";
    leadOfferCard?.remove();
    leadOfferCard = null;
    saveChat();
  }
  function showLeadOffer(question = "") {
    leadOffer = "open";
    leadOfferCard = createLeadOffer(id, bot.name, question, () => conversationId, requestSent, () => {
      closeLeadOffer();
      field.focus();
    });
    messages.append(leadOfferCard);
    messages.scrollTop = messages.scrollHeight;
    saveChat();
  }

  document.title = bot.name;
  document.getElementById("business").textContent = bot.name;
  if (bot.accent) document.body.style.setProperty("--accent", bot.accent);
  appendMessage(managed?.greeting || copy.welcome(bot.name));
  if (!managed?.greeting) appendMessage(copy.offerHelp);
  for (const turn of turns) {
    if (turn.visitor) appendMessage(turn.text, true);
    else appendReply(turn.text, null, new Date(turn.at));
  }

  if (managed?.leadOffer && leadOffer === "open") showLeadOffer(turns.findLast(turn => turn.visitor)?.text);

  const suggestions = managed ? managed.suggestions ?? [] : content.faqs.map(faq => faq.question).slice(0, 4);
  for (const question of turns.length ? [] : suggestions) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = question;
    button.addEventListener("click", () => {
      if (send.disabled) return;
      field.value = question;
      syncSendButton();
      form.requestSubmit();
    });
    questions.append(button);
  }
  questions.hidden = !questions.childElementCount;

  const otherLanguage = language === "es" ? "en" : "es";
  const languageButton = document.createElement("button");
  if (managed ? managed.languages?.includes(otherLanguage) : bot[otherLanguage]) {
    languageButton.type = "button";
    languageButton.className = "language-switch";
    languageButton.lang = otherLanguage;
    languageButton.textContent = copy.switchLanguage;
    languageButton.addEventListener("click", () => {
      if (parentOrigin) window.parent.postMessage(`sakireem-chat-language-${otherLanguage}`, parentOrigin);
      else {
        params.set("lang", otherLanguage);
        location.search = params;
      }
    });
    document.getElementById("preview").append(" · ", languageButton);
  }
  let requestActions = actions;
  if (managed) {
    requestActions = document.createElement("div");
    requestActions.className = "request-actions";
    actions.prepend(requestActions);
  }
  const showQuote = managed ? managed.quoteEnabled !== false :
    (id === "sakireem" && (publicMode || hosted)) || (id === "hvac-arizona-valley" && hosted);
  if (showQuote) {
    addRequestForm(id, () => conversationId, requestActions, "quote", requestSent);
  }
  if (managed?.serviceVisit) addRequestForm(id, () => conversationId, requestActions, "service_visit", requestSent);

  if (managed?.bookingUrl) {
    const recordClick = () => {
      if (!publicMode || !managed.ticket || !globalThis.crypto?.randomUUID) return;
      fetch("/api/chat-booking-click", {
        method: "POST",
        headers: {"Content-Type":"application/json", "X-Chat-Widget-Ticket":managed.ticket},
        body: JSON.stringify({bot:id, language, id:crypto.randomUUID()}),
        keepalive: true
      }).catch(() => {});
    };
    const canEmbed = managed.bookingEmbedUrl && typeof HTMLDialogElement.prototype.showModal === "function";
    const booking = canEmbed ? document.createElement("button") : bookingLink();
    booking.className = "quote-open booking-link";
    booking.textContent = language === "es" ? "Agendar una cita" : "Book an appointment";
    if (canEmbed) {
      booking.type = "button";
      booking.setAttribute("aria-haspopup", "dialog");
      booking.addEventListener("click", () => {
        recordClick();
        openBookingScheduler(booking);
      });
    } else {
      booking.addEventListener("click", recordClick);
      booking.addEventListener("auxclick", event => {
        if (event.button === 1) recordClick();
      });
    }
    requestActions.append(booking);
  }
  actions.hidden = !requestActions.childElementCount && !content.actions.length;

  for (const action of content.actions) {
    const url = new URL(action.url);
    if (url.protocol !== "https:") continue;
    const link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = action.label;
    actions.append(link);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = field.value.trim();
    if (!question || send.disabled) return;
    appendMessage(question, true);
    questions.hidden = true;
    if (document.activeElement === send) field.focus();
    field.value = "";
    syncSendButton();
    if (aiEnabled) {
      send.disabled = languageButton.disabled = true;
      form.setAttribute("aria-busy", "true");
      const bubble = showTyping();
      const showReply = (text) => appendReply(text, bubble);
      try {
        const headers = { "Content-Type": "application/json" };
        if (publicMode) headers["X-Chat-Mode"] = "public";
        addManagedHeaders(headers);
        if (hosted) headers["X-Chat-Preview-Code"] = previewCode || codeField.value.trim();
        const response = await fetch("/api/chat", {
          method: "POST",
          headers,
          body: JSON.stringify({ bot: id, language, message: question, history: history.slice(-HISTORY_LIMIT), conversationId, requestId: crypto.randomUUID(),
            ...(managed?.leadOffer && !leadOffer ? {canOfferForm:true} : {}) })
        });
        if (hosted && response.status === 401) {
          previewCode = "";
          codeField.value = "";
          codeField.required = true;
          codeField.hidden = false;
          field.value = question;
          syncSendButton();
          showReply(copy.invalidCode);
          codeField.focus();
          return;
        }
        const result = await response.json();
        rememberSession(result.conversationId);
        if (result.code === "invalid_session") {
          conversationId = null;
          history.length = 0;
          turns = [];
          try { sessionStorage.removeItem(sessionKey); } catch {}
        }
        if (!response.ok) {
          const explanation = {bot_paused:copy.paused,monthly_limit:copy.monthly,conversation_limit:copy.conversationLimit,request_pending:copy.pending};
          const turn = showReply(explanation[result.code] || (response.status === 429 ? copy.limit : copy.failed));
          if (result.code !== "request_pending") addContactOptions(turn);
          return;
        }
        const { reply } = result;
        if (hosted) {
          previewCode = headers["X-Chat-Preview-Code"];
          codeField.value = "";
          codeField.required = false;
          codeField.hidden = true;
        }
        if (typeof reply !== "string" || !reply.trim()) throw new Error("Empty reply");
        showReply(reply);
        history.push({ role: "user", content: question }, { role: "assistant", content: reply.slice(0, 1200) });
        if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT);
        rememberTurn(question, true);
        rememberTurn(reply);
        // A request may have been sent from the buttons while this reply was on its way.
        if (result.offerForm === true && !leadOffer) showLeadOffer(question);
      } catch {
        addContactOptions(showReply(copy.failed));
      } finally {
        bubble.remove();
        send.disabled = languageButton.disabled = false;
        form.removeAttribute("aria-busy");
      }
      return;
    }
    const query = ` ${normalize(question)} `;
    const answered = content.faqs.map((faq) => ({
      faq,
      matches: faq.keywords.filter((keyword) => query.includes(` ${normalize(keyword)} `)).length
    })).sort((first, second) => second.matches - first.matches)[0];
    appendReply(answered?.matches ? answered.faq.answer : copy.fallback);
  });
  form.hidden = false;
  messages.scrollTop = messages.scrollHeight;
}

start().catch(() => appendMessage(copy.unavailable));

function addManagedHeaders(headers) {
  if (!managed) return;
  headers["X-Chat-Managed"] = "1";
  if (managed.ticket) headers["X-Chat-Widget-Ticket"] = managed.ticket;
}

function bookingLink() {
  const link = document.createElement("a");
  link.href = managed.bookingUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function openBookingScheduler(trigger) {
  let dialog = document.getElementById("booking-scheduler");
  if (!dialog) {
    const spanish = language === "es";
    dialog = document.createElement("dialog");
    dialog.id = "booking-scheduler";
    dialog.className = "booking-scheduler";
    dialog.setAttribute("aria-labelledby", "booking-scheduler-title");

    const heading = document.createElement("div");
    const title = document.createElement("h2");
    title.id = "booking-scheduler-title";
    title.textContent = spanish ? "Agendar una cita" : "Book an appointment";
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = spanish ? "Volver al chat" : "Back to chat";
    back.onclick = () => dialog.close();

    const frame = document.createElement("iframe");
    frame.title = spanish ? "Agenda de citas" : "Appointment scheduler";
    frame.setAttribute("sandbox", "allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox");
    frame.referrerPolicy = "no-referrer";
    frame.src = managed.bookingEmbedUrl;

    const fallback = bookingLink();
    fallback.textContent = spanish ? "Abrir la agenda en otra pestaña" : "Open scheduler in a new tab";
    heading.append(title, back);
    dialog.append(heading, frame, fallback);
    dialog.addEventListener("close", () => trigger.focus());
    document.body.append(dialog);
  }
  dialog.showModal();
}

function requestLabels(kind) {
  const visit = kind === "service_visit";
  return language === "es" ? {
    title:visit ? "Solicitar una visita de servicio" : "Solicitar una cotización en el chat",
    name:"Nombre", contact:"Correo electrónico o teléfono", email:"Correo electrónico",
    phone:"Número de teléfono", address:"Dirección del servicio", time:"Día y horario preferidos",
    timeExample:"Por ejemplo, martes por la mañana (hora local del negocio)",
    visitNote:"La empresa se comunicará contigo para confirmar el horario.",
    project:"Cuéntanos sobre tu proyecto", consent:"Acepto que la empresa me contacte sobre esta solicitud.",
    close:"Cerrar", send:"Enviar solicitud", sent:visit ? "Recibimos tu solicitud. Nos comunicaremos contigo para confirmar." : "Recibimos tu solicitud. Gracias.",
    test:"Vista previa: esta solicitud se marcará como prueba.",
    invalid:"Revisa tus datos de contacto y completa los campos obligatorios.",
    code:"Ingresa el código correcto en el chat y vuelve a intentarlo.",
    retry:"No pudimos confirmar el envío. Intenta de nuevo o comunícate directamente con la empresa."
  } : {
    title:visit ? "Request a service visit" : "Request a quote in chat",
    name:"Name", contact:"Email or phone", email:"Email address",
    phone:"Phone number", address:"Service address", time:"Preferred day and time",
    timeExample:"For example, Tuesday morning (business local time)",
    visitNote:"The business will contact you to confirm a time.",
    project:"Tell us about your project", consent:"I agree that the business may contact me about this request.",
    close:"Close", send:"Send request", sent:visit ? "Request received. We’ll contact you to confirm." : "We received your request. Thank you.",
    test:"Preview: this request will be marked as a test.",
    invalid:"Check your contact details and complete the required fields.",
    code:"Enter the correct preview code in the chat and try again.",
    retry:"We couldn’t confirm your submission. Try again or contact the business directly."
  };
}

function addRequestForm(bot, getConversationId, requestActions, kind, onSent) {
  const visit = kind === "service_visit";
  const titleId = `request-title-${kind}`;
  const labels = requestLabels(kind);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quote-open";
  button.textContent = !managed ? labels.title : language === "es"
    ? (visit ? "Solicitar visita" : "Pedir cotización")
    : (visit ? "Request a service visit" : "Request a quote");
  requestActions.prepend(button);

  const dialog = document.createElement("dialog");
  dialog.className = "quote-dialog";
  dialog.setAttribute("aria-labelledby",titleId);
  dialog.innerHTML = `<form>
    <h2 id="${titleId}">${labels.title}</h2>
    ${requestFields(labels, visit)}
    <div class="quote-buttons"><button type="button">${labels.close}</button><button type="submit">${labels.send}</button></div>
  </form>`;
  document.body.append(dialog);
  const quote = dialog.querySelector("form");
  const isSending = submitRequest(quote, labels, bot, getConversationId, kind, onSent);
  button.onclick = () => dialog.showModal();
  quote.querySelector('[type="button"]').onclick = () => dialog.close();
  dialog.oncancel = event => { if (isSending()) event.preventDefault(); };
}

// The invitation shown under a reply. The form opens only when the visitor asks for it.
function createLeadOffer(bot, name, question, getConversationId, onSent, onDecline) {
  const spanish = language === "es";
  const labels = {...requestLabels("quote"), project:spanish ? "¿Qué necesitas?" : "What do you need?"};
  const card = document.createElement("section");
  card.className = "lead-offer";
  card.setAttribute("aria-labelledby", "lead-offer-title");
  card.innerHTML = `<h2 id="lead-offer-title"></h2>
    <div class="quote-buttons"><button type="button" data-open>${spanish ? "Sí, contáctenme" : "Yes, contact me"}</button><button type="button" data-decline>${spanish ? "No, gracias" : "No thanks"}</button></div>
    <form hidden>${requestFields(labels, false)}
      <div class="quote-buttons"><button type="submit">${spanish ? "Enviar" : "Send"}</button><button type="button" data-decline>${spanish ? "Cancelar" : "Cancel"}</button></div>
    </form>`;
  card.querySelector("h2").textContent = spanish ? `¿Quieres que ${name} se comunique contigo?` : `Would you like ${name} to contact you?`;
  const quote = card.querySelector("form");
  quote.elements.project.value = question;
  submitRequest(quote, labels, bot, getConversationId, "quote", text => {
    onSent(text);
    field.focus();
  });
  card.querySelectorAll("[data-decline]").forEach(button => { button.onclick = onDecline; });
  card.querySelector("[data-open]").onclick = event => {
    event.currentTarget.parentElement.hidden = true;
    quote.hidden = false;
    quote.elements.name.focus({preventScroll:true});
    messages.scrollTop += card.getBoundingClientRect().top - messages.getBoundingClientRect().top - 8;
  };
  return card;
}

function fieldShown(mode) {
  return mode === "optional" || mode === "required";
}

function requestFields(labels, visit) {
  const phoneMode = managed?.phoneMode;
  const addressMode = managed?.addressMode;
  const showPhone = fieldShown(phoneMode);
  const showAddress = fieldShown(addressMode);
  return `${hosted ? `<p>${labels.test}</p>` : ""}
    <label>${labels.name}<input name="name" autocomplete="name" maxlength="100" required></label>
    ${visit ? `<p>${labels.visitNote}</p>` : ""}
    <label>${phoneMode ? labels.email : labels.contact}<input name="contact" ${phoneMode ? 'type="email" autocomplete="email"' : ""} maxlength="254" ${showPhone && phoneMode === "required" ? "" : "required"}></label>
    ${showPhone ? `<label>${labels.phone}<input name="phone" type="tel" autocomplete="tel" maxlength="50" ${phoneMode === "required" ? "required" : ""}></label>` : ""}
    ${showAddress ? `<label>${labels.address}<textarea name="address" autocomplete="street-address" rows="2" maxlength="350" ${addressMode === "required" ? "required" : ""}></textarea></label>` : ""}
    ${visit ? `<label>${labels.time}<input name="preferredTime" placeholder="${labels.timeExample}" maxlength="160" required></label>` : ""}
    <label>${labels.project}<textarea name="project" rows="3" maxlength="1000" required></textarea></label>
    <label class="quote-consent"><input name="confirmed" type="checkbox" required> ${labels.consent}</label>
    <p role="status" aria-live="polite"></p>`;
}

// Sends one request form. Returns a function that tells whether it is still sending.
function submitRequest(quote, labels, bot, getConversationId, kind, onSent) {
  const phoneMode = managed?.phoneMode;
  const controls = [...quote.elements];
  const syncContact = () => {
    if (phoneMode === "optional") quote.elements.contact.required = !quote.elements.phone.value.trim();
  };
  if (phoneMode === "optional") quote.elements.phone.addEventListener("input",syncContact);
  const status = quote.querySelector('[role="status"]');
  let sending = false;
  let previousBody, requestId, quoteConversationId;
  quote.onsubmit = async event => {
    event.preventDefault();
    if (sending) return;
    const data = new FormData(quote);
    const body = {
      bot, language, name:data.get("name").trim(), contact:data.get("contact").trim(),
      project:data.get("project").trim(), confirmed:data.has("confirmed"),
      ...(managed ? {kind,phone:data.get("phone")?.trim() || "",address:data.get("address")?.trim() || "",
        preferredTime:data.get("preferredTime")?.trim() || ""} : {})
    };
    const serialized = JSON.stringify(body);
    if (serialized !== previousBody) {
      requestId = crypto.randomUUID();
      quoteConversationId = getConversationId();
    }
    previousBody = serialized;
    sending = true;
    controls.forEach(control => control.disabled = true);
    status.textContent = "";
    try {
      const headers = {"Content-Type":"application/json","X-Chat-Mode":publicMode ? "public" : "preview"};
      if (hosted) headers["X-Chat-Preview-Code"] = previewCode || codeField.value.trim();
      addManagedHeaders(headers);
      const response = await fetch("/api/chat-leads", {
        method:"POST", headers, body:JSON.stringify({...body,requestId,conversationId:quoteConversationId}),
        signal:AbortSignal.timeout(12000)
      });
      if (response.ok && (await response.json()).code === "saved") {
        quote.reset();
        syncContact();
        previousBody = undefined;
        status.textContent = labels.sent;
        appendReply(labels.sent);
        onSent(labels.sent);
      } else {
        status.textContent = response.status === 401 ? labels.code : response.status === 400 ? labels.invalid : labels.retry;
      }
    } catch {
      status.textContent = labels.retry;
    } finally {
      sending = false;
      controls.forEach(control => control.disabled = false);
    }
  };
  return () => sending;
}
