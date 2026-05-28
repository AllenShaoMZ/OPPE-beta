const Anthropic = require('@anthropic-ai/sdk');
const client = new Anthropic({
  apiKey: 'fe_oa_8a51808d0b93ea79497136380b889a57902b85275300bfaf',
  baseURL: 'https://cc.freemodel.dev'
});
const start = Date.now();
const sysPrompt = `你是 OPPE 产品的 Planner Agent。请输出 JSON，包含 features 数组，至少 10 个功能，每个功能有 id、category、priority、dependencies、description、steps、passes 字段。只输出 JSON，不要 markdown 代码块。`;
client.messages.create({
  model: 'claude-sonnet-4-6',
  max_tokens: 8192,
  system: sysPrompt,
  messages: [{ role: 'user', content: '帮我做一个管理读书笔记的工具' }]
}).then(msg => {
  const text = msg.content[0].type === 'text' ? msg.content[0].text : '非文本';
  const cleaned = text.replace(/^```json\s*/i,'').replace(/^```\s*/i,'').replace(/\s*```$/i,'').trim();
  const parsed = JSON.parse(cleaned);
  console.log('SUCCESS: features count =', parsed.features && parsed.features.length, 'time:', Date.now() - start + 'ms');
  if (parsed.features && parsed.features[0]) {
    console.log('First feature:', JSON.stringify(parsed.features[0]));
  }
}).catch(err => {
  console.log('ERROR:', err.message, 'time:', Date.now() - start + 'ms');
});
