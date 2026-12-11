import { createHmac, randomBytes } from 'node:crypto';
import { ApiError, readJsonBody } from '../cloud-tool/app/server/http.ts';
import { DEFAULT_QWEN_MODEL, classifySearchKeywordsWithQwen, parseQwenTimeoutMilliseconds } from '../cloud-tool/app/server/qwen-classification.ts';

export { DEFAULT_QWEN_MODEL };
const LOCAL_ORIGINS = new Set(['http://127.0.0.1:3400', 'http://localhost:3400']);
const HEADER = 'X-Qwen-Credential-Version';

export function createLocalQwenClassificationHandler(options = {}) {
  const env = options.env || process.env;
  const versionKey = options.credentialVersionKey == null ? randomBytes(32) : Buffer.from(options.credentialVersionKey);
  if (versionKey.byteLength < 32) throw new Error('credentialVersionKey must contain at least 32 bytes');
  return async function handleQwenClassification(request) {
    let version = '';
    const json = (value, status = 200) => Response.json(value, { status, headers: {
      'Cache-Control': 'private, no-store, max-age=0', 'Vary': 'Cookie, Origin',
      'X-Content-Type-Options': 'nosniff', ...(version ? { [HEADER]: version } : {}),
    } });
    try {
      if (request.method !== 'POST') throw new ApiError(405, 'METHOD_NOT_ALLOWED', '该接口仅支持 POST。');
      const origin = new URL(request.url).origin;
      if (!LOCAL_ORIGINS.has(origin) || request.headers.get('origin') !== origin) {
        throw new ApiError(403, 'ORIGIN_FORBIDDEN', '请求来源不受信任。');
      }
      let resolution = { state: 'absent' };
      if (options.apiKeyResolver) {
        try {
          const value = await options.apiKeyResolver(request);
          resolution = typeof value === 'string' ? { state: 'valid', apiKey: value } : value;
        } catch { resolution = { state: 'invalid' }; }
      }
      if (!resolution || !['valid', 'absent'].includes(resolution.state)) {
        throw new ApiError(409, 'MODEL_KEY_REENTRY_REQUIRED', '千问密钥已失效，请在报告设置中重新保存。');
      }
      const apiKey = resolution.state === 'valid' ? resolution.apiKey : env.DASHSCOPE_API_KEY;
      if (apiKey) {
        version = createHmac('sha256', versionKey).update(resolution.state).update('\0').update(apiKey).digest('base64url').slice(0, 32);
        const expected = request.headers.get(HEADER);
        if (expected && expected !== version) throw new ApiError(409, 'MODEL_CREDENTIAL_CHANGED', '千问密钥发生变化，请继续未完成词。');
      }
      const body = await readJsonBody(request, 100_000);
      return json(await classifySearchKeywordsWithQwen(body, {
        apiKey, baseUrl: env.DASHSCOPE_BASE_URL, model: DEFAULT_QWEN_MODEL,
        timeoutMs: parseQwenTimeoutMilliseconds(env.QWEN_TIMEOUT_MS), fetchImpl: options.fetchImpl,
      }));
    } catch (error) {
      return error instanceof ApiError
        ? json({ error: { code: error.code, message: error.message } }, error.status)
        : json({ error: { code: 'QWEN_UNAVAILABLE', message: '千问分类服务暂时不可用，请稍后重试。' } }, 502);
    }
  };
}
