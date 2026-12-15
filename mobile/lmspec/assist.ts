export type AssistantReply = { answer: string; provider: string; count: number };
export type AdapterId = 'corvus' | 'merlin';
export async function askTalon(
  origin: string,
  token: string,
  question: string,
  context?: { id: AdapterId; authorization: string },
): Promise<AssistantReply> {
  const url = new URL(origin);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)))
  )
    throw Error('Use a trusted HTTPS Talon server.');
  if (!token.trim()) throw Error('Enter your Talon token.');
  if (!question.trim() || question.length > 2000)
    throw Error('Enter a question of up to 2,000 characters.');
  if (context && !context.authorization) throw Error('Connect the selected school account first.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(new URL('/v1/assist', url).toString(), {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token.trim(),
        ...(context
          ? { 'X-Talon-Adapter': context.id, 'X-LMSpec-Authorization': context.authorization }
          : {}),
      },
      body: JSON.stringify({ question: question.trim(), includeWork: !!context }),
    }).catch(() => {
      throw Error('Talon is unavailable. Check your server connection.');
    });
    if (response.status === 401) throw Error('Your Talon token is invalid or expired.');
    if (response.status === 429) throw Error('Wait a moment before sending another question.');
    if (!response.ok) throw Error('Talon could not read the selected source or reach the model.');
    const result = await response.json();
    if (
      typeof result?.answer !== 'string' ||
      typeof result.provider !== 'string' ||
      !Number.isInteger(result.count)
    )
      throw Error('Invalid server reply.');
    return result;
  } finally {
    clearTimeout(timer);
  }
}
