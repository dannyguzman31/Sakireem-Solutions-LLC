import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {businessFacts} from "../netlify/business-info.mjs";
import {suggestedQuestions} from "../netlify/widget-content.mjs";
import chat from "../netlify/functions/chat.mjs";

const open = [{open:"09:00",close:"17:00"}];
const info = {
  days:{mon:open,tue:open,wed:open,thu:[{open:"09:00",close:"12:30"},{open:"14:00",close:"24:00"}],
    fri:[{open:"20:00",close:"02:00"}],sat:[{open:"00:00",close:"24:00"}],sun:[]},
  special:[{date:"2026-12-25",label:"Christmas",periods:[]},{date:"2026-12-31",label:"",periods:[{open:"09:00",close:"12:00"}]}],
  hours_note:"Call first",timezone:"America/Phoenix",
  prices:[{name:"Cleaning",price:"$99",note:"New patients"}],
  faqs:[{question:"Parking?",answer:"Free \"behind\" the building"}]
};

test("business info becomes readable facts in the business's own time", () => {
  // Still December 31 in Phoenix, already January 1 in UTC.
  const text = businessFacts(info,new Date("2027-01-01T05:30:00Z"));
  assert.match(text,/now Thursday, December 31, 2026 at 10:30\sPM/);
  assert.match(text,/Monday: 9:00 AM to 5:00 PM/);
  assert.match(text,/Thursday: 9:00 AM to 12:30 PM and 2:00 PM to midnight/);
  assert.match(text,/Friday: 8:00 PM to 2:00 AM the next morning/);
  assert.match(text,/Saturday: Open 24 hours/);
  assert.match(text,/Sunday: Closed/);
  assert.match(text,/Thursday, December 31, 2026: 9:00 AM to 12:00 PM/);
  assert.doesNotMatch(text,/Christmas/);
  assert.match(text,/Cleaning: \$99 \(New patients\)/);
  assert.match(text,/Q: Parking\?\nA: Free/);
  assert.deepEqual(suggestedQuestions("es",text),["¿Qué servicios ofrecen?","¿Cuál es su horario?","¿Cuánto cuesta?"]);
});

test("empty business info adds nothing", () => {
  assert.equal(businessFacts(null),"");
  assert.equal(businessFacts({special:[],prices:[],faqs:[],hours_note:"",timezone:"America/Phoenix"}),"");
  assert.doesNotMatch(businessFacts({prices:info.prices,timezone:"America/Phoenix"}),/Hours/);
});

test("the assistant prefers the business's current details over older answers", async () => {
  const originalFetch = globalThis.fetch, originalEnv = {...process.env}, originalError = console.error;
  Object.assign(process.env,{OPENAI_API_KEY:"test",CHAT_PREVIEW_CODE:"code",CHAT_MANAGER_MODE:"all",
    SUPABASE_URL:"https://test.supabase.co",SUPABASE_SECRET_KEY:"sb_secret_test"});
  let sent, answer;
  globalThis.fetch = async (url,options) => {
    if (url.endsWith("/chat_widget_config")) return Response.json({name:"Client",language_mode:"both"});
    if (url.endsWith("/chat_admit_widget")) return Response.json({allowed:true,conversation_id:randomUUID()});
    if (url.endsWith("/chat_knowledge")) return Response.json("Cleaning costs $80");
    if (url.endsWith("/chat_business_info")) {
      assert.deepEqual(JSON.parse(options.body),{p_bot:"client"});
      return answer();
    }
    if (url.endsWith("/chat_source_passages")) return Response.json([]);
    if (url.endsWith("/chat_finish_with_transcript")) return Response.json(true);
    sent = JSON.parse(options.body).instructions;
    return Response.json({output:[{type:"message",content:[{type:"output_text",text:"Hi"}]}]});
  };
  const ask = () => chat(new Request("https://chat.example/api/chat",{method:"POST",
    headers:{"X-Chat-Managed":"1","X-Chat-Preview-Code":"code"},
    body:JSON.stringify({bot:"client",language:"en",message:"Price?",history:[],requestId:randomUUID()})}));
  try {
    answer = () => Response.json(info);
    assert.equal((await ask()).status,200);
    assert.match(sent,/Cleaning costs \$80/);
    assert.match(sent,/Cleaning: \$99/);
    assert.match(sent,/always use these current details/);
    answer = () => Response.json({code:"PGRST202"},{status:404});
    assert.equal((await ask()).status,200);
    assert.doesNotMatch(sent,/Current business details/);
    console.error = () => {};
    answer = () => Response.json({},{status:500});
    assert.equal((await ask()).status,503);
  } finally {
    console.error = originalError;
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env,originalEnv);
  }
});
