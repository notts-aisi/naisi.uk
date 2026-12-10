/**
 * THE STAND-INS FOR THE TWO SERVICES THE SITE CALLS BY AN ADDRESS WRITTEN
 * INTO ITS CODE: the AI-writing detector and the reCAPTCHA check.
 *
 * One small server on loopback. The server's blocker (`preload.cjs`) points
 * those two addresses here, so the stand-ins answer because the addresses are
 * pointed at them, and a call to any other address is refused. It answers
 * the calls the site makes and no others: a call it does not know is a 404.
 * It keeps what was asked (the path only) so a spec can say the check ran
 * here.
 */
import { createServer } from "node:http";

/** The reading every detector call is answered with. Made up, and fixed. */
export const STAND_IN_READING = {
  stage: "STAGE_SUCCESS",
  prediction_short: "Human",
  headline: "Written by a person (stand-in answer)",
  fraction_ai: 0,
  fraction_ai_assisted: 0,
  fraction_human: 1,
  windows: [],
};

export function startStandIns({ port, log = () => {} }) {
  const asked = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const [, service, ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}`;
    asked.push(`${request.method} ${service}${path}`);
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    request.resume();
    if (service === "detector" && request.method === "POST" && path === "/task") return send(200, { task_id: "browser-spec-task" });
    if (service === "detector" && request.method === "GET" && path.startsWith("/task/")) return send(200, STAND_IN_READING);
    if (service === "recaptcha" && path === "/recaptcha/api/siteverify") return send(200, { success: true, hostname: "127.0.0.1" });
    return send(404, { error: "the stand-in does not know this call" });
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => {
      log(`Stand-ins for the AI-writing detector and the reCAPTCHA check are up on 127.0.0.1:${port}.`);
      resolve({ asked, close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}
