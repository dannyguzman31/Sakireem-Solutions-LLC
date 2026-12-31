// The model ends a reply with a hidden note when the business facts don't cover a question.
export const unansweredInstructions = `If the visitor asks something about this business that the facts and excerpts do not answer, reply as usual, then add one final line in exactly this form:
[[UNANSWERED: question]]
Add it every time you tell the visitor that you don't have some information about this business. Earlier replies in this conversation are shown with the line removed, so do not copy them by leaving it out.
Write one complete question under 120 characters, in the language of the visitor's latest message, as a customer would ask the business. Keep the exact topic: write "Can I pay with cryptocurrency?", not "Payment methods".
Leave out who the visitor is: their name, contact details, and personal or medical situation. Still add the line for the question itself, such as "Is the office wheelchair accessible?".
Never mention this line to the visitor. Do not add it for greetings, custom quote requests, questions you answered, or topics unrelated to this business.`;

const complete = /\[\[?\s*UNANSWERED\s*:([^\]]*)\]\]?/gi;
// A reply that reaches its length limit can end partway through the note.
const partial = /\[\[?\s*UNANSWERED[\s\S]*$/i;
const personal = /@|https?:|www\.|\d(?:[\s().-]*\d){6,}/i;

export function splitReply(text) {
  const note = [...text.matchAll(complete)][0]?.[1].trim().replace(/\s+/g," ") || "";
  return {
    reply: text.replace(complete,"").replace(partial,"").trim(),
    question: note && note.length <= 200 && !personal.test(note) ? note : null
  };
}
