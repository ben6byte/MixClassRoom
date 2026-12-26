'use strict'
// Keep the teacher picker and the local service on the same provider list.
;(function(){
// Provider selection only edits the form. Model availability and billing depend on the teacher's account.
const providers=[
 {"region":"国内","label":"DeepSeek","name":"DeepSeek","base":"https://api.deepseek.com","format":"chat","example":"deepseek-flash","note":"使用开放平台 API 密钥。","docs":"https://api-docs.deepseek.com/zh-cn/"},
 {"region":"国内","label":"通义千问","name":"阿里云百炼 · 通义千问","base":"https://dashscope.aliyuncs.com/compatible-mode/v1","format":"chat","example":"qwen-plus","note":"北京地域通用地址。其他地域或专属业务空间请按控制台改地址。","docs":"https://help.aliyun.com/zh/model-studio/get-api-key"},
 {"region":"国内","label":"智谱 GLM","name":"智谱开放平台 · GLM","base":"https://open.bigmodel.cn/api/paas/v4","format":"chat","example":"glm-4.7-flash","note":"使用智谱国内通用接口，编程套餐请按控制台改地址。","docs":"https://docs.bigmodel.cn/cn/guide/develop/openai/introduction"},
 {"region":"国内","label":"Kimi","name":"月之暗面 · Kimi","base":"https://api.moonshot.cn/v1","format":"chat","example":"kimi-k3.1-pro","note":"请使用中国大陆开放平台签发的密钥。","docs":"https://platform.moonshot.cn/docs/guide/start-using-kimi-api"},
 {"region":"国内","label":"豆包","name":"火山方舟 · 豆包","base":"https://ark.cn-beijing.volces.com/api/v3","format":"chat","example":"doubao-seed-2-2-turbo-261215","note":"北京地域。请填写已开通的模型 ID 或推理接入点 ID。","docs":"https://docs.volcengine.com/docs/ark/compatible-with-openai-sdk?lang=zh"},
 {"region":"国外","label":"OpenAI","name":"OpenAI · GPT","base":"https://api.openai.com/v1","format":"responses","example":"gpt-6.1-terra","note":"使用 API 平台密钥，按项目可用模型选择 ID。","docs":"https://developers.openai.com/api/reference/resources/responses/methods/create"},
 {"region":"国外","label":"Gemini","name":"Google · Gemini","base":"https://generativelanguage.googleapis.com/v1beta/openai","format":"chat","example":"gemini-helium","note":"使用 Gemini API 的 OpenAI 兼容接口。","docs":"https://ai.google.dev/gemini-api/docs/openai"},
 {"region":"国外","label":"Claude","name":"Anthropic · Claude","base":"https://api.anthropic.com/v1","format":"chat","example":"claude-haiku-5-5","note":"使用兼容接口和单个工作区的密钥。暂不支持额外工作区请求头。","docs":"https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk"},
 {"region":"国外","label":"Grok","name":"Grok","base":"https://api.grok.com/v1","format":"responses","example":"grok-4.7","note":"请按账号已开通的推理模型填写。","docs":"https://docs.x.ai/developers/quickstart"},
 {"region":"国外","label":"Mistral","name":"Mistral AI","base":"https://api.mistral.ai/openai/v1","format":"chat","example":"mistral-small-latest","note":"使用 Mistral 的 OpenAI 兼容接口。","docs":"https://docs.mistral.ai/inference/conversations/chat-completion"}
]
const bare=value=>value.trim().replace(/\/+$/,'')
const providerAt=value=>providers.find(x=>x.base===bare(value))
const hosts=new Set(providers.map(p=>new URL(p.base).hostname))
function keyRequired(model){
 if(!model.base)return false
 // A different API version on a preset host still needs a key. A previous
 // session-only key must not silently turn a custom service into anonymous access.
 return !!(model.remembered||model.savedWithKey||hosts.has(new URL(model.base).hostname.replace(/\.$/,'')))
}
const catalog={providers,providerAt,bare,keyRequired}
if(typeof module==='object'&&module.exports)module.exports=catalog
else globalThis.Kickoff.agent.catalog=catalog
})()
