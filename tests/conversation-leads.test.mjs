import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {splitReply} from "../netlify/unanswered.mjs";
import chat from "../netlify/functions/chat.mjs";

test("the contact form note never reaches the visitor", () => {
  for (const note of ["[[CONTACT_FORM]]","[contact form]","[[ CONTACT_FORM ]]"]) {
    assert.deepEqual(splitReply(`Cleanings are $99.\n${note}`),{reply:"Cleanings are $99.",offer:true,question:null});
  }
  for (const both of ["[[UNANSWERED: Crown price?]]\n[[CONTACT_FORM]]","[[CONTACT_FORM]]\n[[UNANSWERED: Crown price?]]"]) {
    assert.deepEqual(splitReply(`Call us.\n${both}`),{reply:"Call us.",offer:true,question:"Crown price?"});
  }
  for (const cut of ["[[","[[CONT","[[CONTACT_FORM","[[UNANS"]) {
    assert.deepEqual(splitReply(`Call us.\n${cut}`),{reply:"Call us.",offer:false,question:null},cut);
  }
});

test("the form is offered only when it is switched on and still needed", async () => {
  const originalFetch = globalThis.fetch, originalEnv = {...process.env};
  Object.assign(process.env,{OPENAI_API_KEY:"test",CHAT_PREVIEW_CODE:"code",CHAT_MANAGER_MODE:"all",
    SUPABASE_URL:"https://test.supabase.co",SUPABASE_SECRET_KEY:"sb_secret_test"});
  let enabled, sent, finished;
  globalThis.fetch = async (url,options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith("/chat_widget_config")) return Response.json({name:"Client",language_mode:"both",lead_offer_enabled:enabled});
    if (url.endsWith("/chat_admit_widget")) return Response.json({allowed:true,conversation_id:randomUUID()});
    if (url.endsWith("/chat_finish_with_transcript")) { finished = body.p_reply; return Response.json(true); }
    if (url.includes("/rpc/")) return Response.json(url.endsWith("/chat_knowledge") ? "Facts" : url.endsWith("/chat_source_passages") ? [] : null);
    sent = body.instructions;
    return Response.json({output:[{type:"message",content:[{type:"output_text",text:"It costs $99.\n[[CONTACT_FORM]]"}]}]});
  };
  const ask = async extra => (await chat(new Request("https://chat.example/api/chat",{method:"POST",
    headers:{"X-Chat-Managed":"1","X-Chat-Preview-Code":"code"},
    body:JSON.stringify({bot:"client",language:"en",message:"Price?",history:[],...extra})}))).json();
  try {
    enabled = true;
    let result = await ask({canOfferForm:true});
    assert.equal(result.reply,"It costs $99.");
    assert.equal(finished,"It costs $99.");
    assert.equal(result.offerForm,true);
    assert.match(sent,/\[\[CONTACT_FORM\]\]/);
    result = await ask();
    assert.equal(result.offerForm,undefined);
    assert.equal(result.reply,"It costs $99.");
    assert.doesNotMatch(sent,/CONTACT_FORM/);
    assert.match(sent,/cannot pass on messages/);
    for (enabled of [false,undefined]) {
      assert.equal((await ask({canOfferForm:true})).offerForm,undefined);
      assert.doesNotMatch(sent,/CONTACT_FORM|cannot pass on messages/);
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env,originalEnv);
  }
});
