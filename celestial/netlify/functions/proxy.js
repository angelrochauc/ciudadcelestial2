const https = require("https");

const GAS_URL = "https://script.google.com/macros/s/AKfycbxCRfO88yZX_PezhffwqgCc3J8Vlt1tOMEzq-x6j4cLVihbQSMsBUoxWXzyBboNAe1ZmA/exec";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

function doRequest(method, url, body, depth = 0) {
  if (depth > 10) return Promise.reject(new Error("Too many redirects"));
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const buf = body ? Buffer.from(body, "utf8") : null;
    const opts = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method,
      headers: {
        "User-Agent": "Mozilla/5.0",
        ...(buf ? {
          "Content-Type": "application/json",
          "Content-Length": buf.length,
        } : {}),
      },
    };

    const req = https.request(opts, (res) => {
      console.log(`[${depth}] ${method} ${url} → ${res.statusCode}`);
      
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        const loc = res.headers.location;
        const next = loc.startsWith("http") ? loc : `https://${u.hostname}${loc}`;
        console.log(`Redirect → ${next}`);
        // Siempre reenviar con el mismo método y body
        return doRequest(method, next, body, depth + 1).then(resolve).catch(reject);
      }

      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        console.log(`Response body preview: ${data.substring(0, 200)}`);
        resolve({ status: res.statusCode, body: data, ct: res.headers["content-type"] || "" });
      });
    });

    req.on("error", reject);
    if (buf) req.write(buf);
    req.end();
  });
}

exports.handler = async function(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS, body: "" };
  }

  try {
    let result;

    if (event.httpMethod === "GET") {
      result = await doRequest("GET", GAS_URL, null);
    } else if (event.httpMethod === "POST") {
      console.log("POST body recibido:", event.body ? event.body.substring(0, 300) : "VACÍO");
      result = await doRequest("POST", GAS_URL, event.body || "{}");
    } else {
      return { statusCode: 405, headers: CORS, body: "Method not allowed" };
    }

    if (result.ct.includes("text/html")) {
      console.error("GAS devolvió HTML:", result.body.substring(0, 400));
      return {
        statusCode: 502,
        headers: CORS,
        body: JSON.stringify({ error: "GAS_HTML", detalle: result.body.substring(0, 400) }),
      };
    }

    return { statusCode: 200, headers: CORS, body: result.body };

  } catch (err) {
    console.error("Proxy error:", err.message);
    return {
      statusCode: 500,
      headers: CORS,
      body: JSON.stringify({ error: err.message }),
    };
  }
};