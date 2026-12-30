import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {dailyLimits,reservePublicReply} from "../netlify/public-chat-budget.mjs";
import {contactOptions,suggestedQuestions} from "../netlify/widget-content.mjs";
import chat from "../netlify/functions/chat.mjs";

function memoryStore() {
  const values = new Map();
  let version = 0;
  return {
    values,
    async getWithMetadata(key) { const found = values.get(key); return found ? {...found} : null; },
    async setJSON(key, data, {onlyIfMatch,onlyIfNew}) {
      const found = values.get(key);
      if (onlyIfNew ? found : found?.etag !== onlyIfMatch) return {modified:false};
      values.set(key,{data,etag:String(++version)});
      return {modified:true};
    }
  };
}

test("one busy client cannot use up another client's replies", async () => {
  const store = memoryStore();
  const options = {now:new Date("2026-12-30T12:00:00Z"),limits:{client:2,total:3}};
  assert.equal(await reservePublicReply(store,"busy",options),null);
  assert.equal(await reservePublicReply(store,"busy",options),null);
  assert.equal(await reservePublicReply(store,"busy",options),"client");
  assert.equal(await reservePublicReply(store,"quiet",options),null);
  assert.equal(await reservePublicReply(store,"quiet",options),"total");
  assert.equal(await reservePublicReply(store,"busy",{...options,now:new Date("2026-12-31T00:00:00Z")}),null);
});

test("simultaneous replies are counted exactly", async () => {
  const store = memoryStore();
  const options = {now:new Date("2026-12-30T12:00:00Z"),limits:{client:100,total:100}};
  await Promise.all(Array.from({length:6},() => reservePublicReply(store,"busy",options)));
  assert.equal(store.values.get("clients/busy/2026-12-30").data,6);
  assert.equal(store.values.get("2026-12-30").data,6);
});

test("daily limits come from settings and ignore invalid values", () => {
  assert.deepEqual(dailyLimits({}),{client:500,total:2000});
  assert.deepEqual(dailyLimits({CHAT_CLIENT_DAILY_REPLIES:"50",CHAT_TOTAL_DAILY_REPLIES:" 900 "}),{client:50,total:900});
  assert.deepEqual(dailyLimits({CHAT_CLIENT_DAILY_REPLIES:"lots",CHAT_TOTAL_DAILY_REPLIES:"-1"}),{client:500,total:2000});
});

test("suggestions only cover published topics", () => {
  assert.deepEqual(suggestedQuestions("en",""),[]);
  assert.deepEqual(suggestedQuestions("en","We clean teeth."),["What services do you offer?"]);
  assert.deepEqual(suggestedQuestions("en","Open Monday to Friday. Cleanings are $99."),
    ["What services do you offer?","What are your hours?","How much does it cost?"]);
  assert.deepEqual(suggestedQuestions("es","Horario: lunes a viernes. Atendemos todo Phoenix."),
    ["¿Qué servicios ofrecen?","¿Cuál es su horario?","¿Qué zonas atienden?"]);
});

test("contact options stay hidden unless valid", () => {
  assert.deepEqual(contactOptions({}),{phone:null,dial:null,text:false,email:null});
  assert.deepEqual(contactOptions({public_phone:"+1 602-555-0142"}),{phone:"+1 602-555-0142",dial:"+16025550142",text:false,email:null});
  assert.equal(contactOptions({contact_email:"private@example.com"}).email,null);
});

test("the assistant receives six exchanges and the client's contact details", async () => {
  const originalFetch = globalThis.fetch, originalEnv = {...process.env};
  Object.assign(process.env,{OPENAI_API_KEY:"test",CHAT_PREVIEW_CODE:"code",CHAT_MANAGER_MODE:"all",
    SUPABASE_URL:"https://test.supabase.co",SUPABASE_SECRET_KEY:"sb_secret_test"});
  let sent;
  globalThis.fetch = async (url,options) => {
    if (url.endsWith("/chat_widget_config")) return Response.json({name:"Client",language_mode:"both",
      quote_button_enabled:false,public_phone:"602-555-0142"});
    if (url.endsWith("/chat_admit_widget")) return Response.json({allowed:true,conversation_id:randomUUID()});
    if (url.endsWith("/chat_business_info")) return Response.json(null);
    if (url.endsWith("/chat_knowledge")) return Response.json("Facts");
    if (url.endsWith("/chat_source_passages")) return Response.json([]);
    if (url.endsWith("/chat_finish_with_transcript")) return Response.json(true);
    sent = JSON.parse(options.body);
    return Response.json({output:[{type:"message",content:[{type:"output_text",text:"Hi"}]}]});
  };
  const ask = history => chat(new Request("https://chat.example/api/chat",{method:"POST",
    headers:{"X-Chat-Managed":"1","X-Chat-Preview-Code":"code"},
    body:JSON.stringify({bot:"client",language:"en",message:"And Saturday?",history,requestId:randomUUID()})}));
  const entries = count => Array.from({length:count},(_,i) => ({role:i % 2 ? "assistant" : "user",content:"é".repeat(i % 2 ? 1200 : 350)}));
  try {
    assert.equal((await ask(entries(12))).status,200);
    assert.equal(sent.input.length,13);
    assert.match(sent.instructions,/refer them to phone 602-555-0142\./);
    assert.doesNotMatch(sent.instructions,/quote button/);
    assert.equal((await ask(entries(13))).status,400);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env,originalEnv);
  }
});
