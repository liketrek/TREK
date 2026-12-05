import { readEnv } from '../app-config';

/** Options shared by chat and extraction. They apply only to OpenRouter's own endpoint. */
export function openRouterRequestOptions(baseUrl: string, model: string) {
  if (baseUrl !== 'https://openrouter.ai/api/v1') return {};
  const upstream = readEnv().integrations.openRouterProvider;
  if (!upstream) return {};
  const deepSeekFlash = /^deepseek\/deepseek-v4\.1-flash(?:-1017)?(?:[:@].+)?$/.test(model);
  return {
    provider: { only: [upstream], allow_fallbacks: false },
    ...(deepSeekFlash ? { reasoning: { effort: 'low' } } : {}),
  };
}
