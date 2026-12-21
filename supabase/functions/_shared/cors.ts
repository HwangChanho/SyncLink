/**
 * 브라우저(웹 앱)에서 부를 수 있게 하는 공용 CORS 래퍼.
 *
 * 왜: 브라우저는 다른 주소로 POST 하기 전에 OPTIONS 로 먼저 묻는다. 이 물음에 답하지 않는 함수는
 *     앱(네이티브)에서는 되고 웹에서만 «Failed to send a request to the Edge Function» 으로 실패한다
 *     (12-21 확인: parse-event·disambiguate-voice·suggest-slot).
 * 보안: 출처를 '*' 로 여는 것은 다른 함수들과 같은 정책이다. 쿠키를 쓰지 않고 Authorization 토큰으로만
 *       인증하므로, 토큰이 없는 다른 사이트가 대신 부를 수 없다. OPTIONS 는 본문·DB 에 닿지 않는다.
 */
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * 처리 함수를 감싸 OPTIONS 에 답하고, 모든 응답(오류 포함)에 허용 헤더를 붙인다.
 * @param handler - 원래 요청 처리 함수
 * @returns Deno.serve 에 넘길 처리 함수
 */
export function withCors(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
    const res = await handler(req);
    for (const [name, value] of Object.entries(CORS_HEADERS)) res.headers.set(name, value);
    return res;
  };
}
