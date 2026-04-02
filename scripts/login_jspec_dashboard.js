#!/usr/bin/env node

import crypto, { constants as cryptoConstants } from "node:crypto";
import { chromium } from "playwright";

const LOGIN_BASE_URL = "https://trade-automation.lumin-ai.cn";
const LUMIN_TOOLS_BACKEND_URL = `${LOGIN_BASE_URL}/lumin-tools-backend/v1`;
const LUMIN_SSO_PUBLIC_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3FowrY7xqYv0soW98dEdH0FO2RNS8w+pzH0jnrGFRDP5lAb3nKPbPRlL6wMOlBIJohU/feLW42YX+EfWfeWqb2yUqYglGZdUG+c3yUegB4SMG/eXxNybXUe6Xkk8n80NVlR0jLeFUSCSU0HeRlida2mOAttpjhEBdjkXzHcH2jpbkh1edDJ7fCtOSJ2fFrcQ22fIVEfQK6zQAZ5ry3T5671vbQwH4fQV6Ubb264DY8cnBHzciBcaASApaY+hE+TGxkCEtxxmxc3t1EPRtgs0e77LrJ7/ut3OYQOprZ9HTWRY55aqeiRNH+GlV4o5jHtv618FtyPMkerQM8vSsMmecwIDAQAB";
const CLIENT_ID = "lumin-tools-extension";
const SECRET_KEY = "trading.lumin-ai.cn";
const LOCAL_STORAGE_PATH =
  "/pxf-service-omarketservice/LoginFormal?userType=30";
const INFORMATION_DISCLOSURE_ROUTE =
  "/pxf-settlement-outnetpub/columnHomeLeftMenuNew";
const INFORMATION_DISCLOSURE_URL =
  "/pxf-settlement-outnetpub/#/pxf-settlement-outnetpub/columnHomeLeftMenuNew";

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith("--")) {
      continue;
    }
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key.slice(2)] = "true";
      continue;
    }
    args[key.slice(2)] = next;
    i += 1;
  }
  return args;
}

function requireArg(args, key) {
  const value = args[key];
  if (!value) {
    throw new Error(`缺少必填参数 --${key}`);
  }
  return value;
}

function generateRandomKey(length = 32) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(
    { length },
    () => chars[Math.floor(Math.random() * chars.length)],
  ).join("");
}

function toPemPublicKey(publicKey) {
  const chunks = publicKey.match(/.{1,64}/g);
  if (!chunks) {
    throw new Error("公钥格式不正确");
  }
  return `-----BEGIN PUBLIC KEY-----\n${chunks.join("\n")}\n-----END PUBLIC KEY-----`;
}

function encryptByPublicKey(data, publicKey) {
  const pem = toPemPublicKey(publicKey);
  return crypto
    .publicEncrypt(
      {
        key: pem,
        padding: cryptoConstants.RSA_PKCS1_PADDING,
      },
      Buffer.from(data, "utf8"),
    )
    .toString("base64");
}

function encryptWithAes(message, key) {
  const normalizedKey = Buffer.from(key.padEnd(32, "\0").slice(0, 32), "utf8");
  const cipher = crypto.createCipheriv("aes-256-ecb", normalizedKey, null);
  cipher.setAutoPadding(true);
  return Buffer.concat([
    cipher.update(message, "utf8"),
    cipher.final(),
  ]).toString("base64");
}

function generateHmac(message) {
  return crypto.createHmac("sha512", SECRET_KEY).update(message).digest("hex");
}

function generateUuid() {
  return crypto.randomUUID();
}

const SCRIPT_TIMEOUT_MS = 90_000;

function isTargetClosedError(err) {
  if (!(err instanceof Error)) {
    return false;
  }
  return /Target page, context or browser has been closed|Target closed|Protocol error.*Target closed/i.test(
    err.message,
  );
}

async function waitForNetworkSettle(page, maxWaitMs = 8_000, quietMs = 1_500) {
  let inflight = 0;
  let lastActivity = Date.now();
  const onRequest = () => {
    inflight += 1;
    lastActivity = Date.now();
  };
  const onDone = () => {
    inflight = Math.max(0, inflight - 1);
    lastActivity = Date.now();
  };
  page.on("request", onRequest);
  page.on("response", onDone);
  page.on("requestfailed", onDone);
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      await page.waitForTimeout(300);
    } catch (err) {
      if (isTargetClosedError(err)) {
        break;
      }
      throw err;
    }
    if (inflight === 0 && Date.now() - lastActivity >= quietMs) {
      break;
    }
  }
  page.off("request", onRequest);
  page.off("response", onDone);
  page.off("requestfailed", onDone);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    throw new Error(
      `请求失败 ${response.status} ${url}\n${typeof data === "string" ? data : JSON.stringify(data)}`,
    );
  }
  return data;
}

async function loginLumin({ luminUser, luminPass }) {
  const randomKey = generateRandomKey(32);
  const base64Key = Buffer.from(randomKey, "utf8").toString("base64");
  const encryptedBody = encryptWithAes(
    JSON.stringify({ username: luminUser, password: luminPass }),
    randomKey,
  );
  const encryptKey = encryptByPublicKey(base64Key, LUMIN_SSO_PUBLIC_KEY);

  const response = await requestJson(
    `${LUMIN_TOOLS_BACKEND_URL}/lumin/auth/doLogin`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Type": "dashboard",
      },
      body: JSON.stringify({
        encrypted_body: encryptedBody,
        encrypt_key: encryptKey,
        username: luminUser,
      }),
    },
  );

  const token = response?.data?.accessToken;
  if (!token) {
    throw new Error(`doLogin 失败: ${JSON.stringify(response)}`);
  }
  console.log("[progress] auth|Lumin 登录成功");
  return { token, response };
}

async function resolveAccount({ token, marketId, username }) {
  const response = await requestJson(`${LUMIN_TOOLS_BACKEND_URL}/proxy/list`, {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ source: "Dashboard" }),
  });
  const market = response?.data?.find((item) => item.marketId === marketId);
  if (!market) {
    throw new Error(`未找到市场配置: ${marketId}`);
  }

  const normalizedUsername =
    marketId === "PSGCC" && username.includes("_")
      ? username.split("_").slice(1).join("_")
      : username;
  const account = market.accountProxyList?.find(
    (item) => item.account === username || item.account === normalizedUsername,
  );
  if (!account) {
    throw new Error(`未找到用户名: ${username}`);
  }

  console.log(
    `[progress] account|已匹配账号 ${account.account} (${account.accountName})`,
  );

  return {
    market,
    account,
    proxyUrl: `http://${account.proxyAccount}:${account.proxyPwd}@${account.proxyIp}:${account.proxyPort}`,
  };
}

function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[（(].*?[）)]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, "");
}

function getLeafFieldName(field) {
  return (
    String(field ?? "")
      .split("-")
      .map((item) => item.trim())
      .filter(Boolean)
      .pop() || String(field ?? "")
  );
}

function collectJsonPaths(value, prefix = "", paths = new Set(), depth = 0) {
  if (value == null || depth > 4) {
    return paths;
  }

  if (Array.isArray(value)) {
    paths.add(prefix ? `${prefix}[]` : "[]");
    for (const item of value.slice(0, 3)) {
      collectJsonPaths(item, prefix ? `${prefix}[]` : "[]", paths, depth + 1);
    }
    return paths;
  }

  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      paths.add(nextPrefix);
      collectJsonPaths(nested, nextPrefix, paths, depth + 1);
    }
  }

  return paths;
}

const MAX_RESPONSE_BODY_SIZE = 512_000;

function withTimeout(promise, ms, fallback) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function parseResponseBody(text, contentType) {
  if (!text) {
    return { responseFieldPaths: [], responseBodySnippet: "" };
  }

  const snippet = text.slice(0, 20_000);
  const looksLikeJson =
    text.trim().startsWith("{") || text.trim().startsWith("[");
  if (!contentType?.includes("json") && !looksLikeJson) {
    return { responseFieldPaths: [], responseBodySnippet: snippet };
  }

  try {
    const parsed = JSON.parse(text);
    return {
      responseFieldPaths: [...collectJsonPaths(parsed)].slice(0, 200),
      responseBodySnippet: JSON.stringify(parsed).slice(0, 20_000),
    };
  } catch {
    return { responseFieldPaths: [], responseBodySnippet: snippet };
  }
}

function scoreTrace(trace, targetFields, featureName, menuPath, menuClickTime) {
  const searchable = normalizeText(
    [
      trace.url,
      trace.responseBodySnippet,
      trace.responseFieldPaths.join(" "),
      featureName,
      menuPath,
    ].join(" "),
  );
  const matchedFields = [];
  let score = 0;

  for (const originalField of targetFields) {
    if (!originalField || ["日期", "文件"].includes(originalField)) {
      continue;
    }

    const field = normalizeText(originalField);
    const leaf = normalizeText(getLeafFieldName(originalField));
    if (field && searchable.includes(field)) {
      matchedFields.push(originalField);
      score += 28;
      continue;
    }
    if (leaf && searchable.includes(leaf)) {
      matchedFields.push(originalField);
      score += 16;
    }
  }

  const urlText = trace.url.toLowerCase();
  if (/list|page|query|detail|export|settlement|bill|result/.test(urlText)) {
    score += 8;
  }
  if (/load|search|find/.test(urlText)) {
    score += 10;
  }
  if (/dynamictablequerydata|getdata|querypage|querylist/.test(urlText)) {
    score += 18;
  }
  if (/defaultday|defaultdate|init|config/.test(urlText)) {
    score -= 14;
  }
  if (
    /gatewayconfig|getsystemtime|currentuser|information|querymemberstype|habitpersonality|message\/log|menu\/tree|window|queryparent|changeinformationtypeidnew/i.test(
      urlText,
    )
  ) {
    score -= 40;
  }
  if (urlText.endsWith(".html")) {
    score += 12;
  }
  if (trace.status && trace.status >= 200 && trace.status < 300) {
    score += 6;
  }
  if (trace.responseFieldPaths.length > 0) {
    score += Math.min(12, trace.responseFieldPaths.length / 4);
  }
  const isChartLikeTrace =
    trace.responseFieldPaths.some((item) => /^chartAttr(\.|$)|^chartAttr\.series/i.test(item)) ||
    /op=chart|writer_out_html|chartAttr/i.test(
      `${trace.url} ${trace.responseBodySnippet ?? ""}`,
    );
  if (isChartLikeTrace) {
    score += 36;
  }
  if (
    trace.responseFieldPaths.some((item) => /rows|list|total|page/i.test(item))
  ) {
    score += 18;
  }
  if (
    isChartLikeTrace &&
    targetFields.some((item) => /时刻|时间|时段|潮流|负荷|出力|电价|电力/.test(item))
  ) {
    score += 18;
  }
  if (
    trace.responseFieldPaths.length > 0 &&
    trace.responseFieldPaths.every((item) => /day|date|week|month/i.test(item))
  ) {
    score -= 12;
  }
  if (menuClickTime && Date.parse(trace.startedAt) >= menuClickTime) {
    score += trace.resourceType === "document" ? 22 : 32;
  }

  return {
    ...trace,
    matchedFields,
    score: Math.round(score),
  };
}

function compactTrace(trace) {
  return {
    ...trace,
    responseFieldPaths: trace.responseFieldPaths.slice(0, 12),
    responseBodySnippet: undefined,
    requestBody: undefined,
  };
}

function selectUsefulTraces(traces) {
  const deduped = [];
  const seen = new Set();
  for (const trace of traces) {
    const key = `${trace.method}|${trace.url}|${trace.responseBodySnippet ?? ""}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(trace);
  }
  return deduped.slice(0, 4).map(compactTrace);
}

function extractDataRows(trace, maxRows = 3) {
  const { responseBodySnippet, responseFieldPaths = [] } = trace;
  if (!responseBodySnippet) {
    return [];
  }
  try {
    const parsed = JSON.parse(responseBodySnippet);

    const arrayPrefixes = new Map();
    for (const path of responseFieldPaths) {
      const marker = path.indexOf("[]");
      if (marker === -1) {
        continue;
      }
      const prefix = path.slice(0, marker);
      arrayPrefixes.set(prefix, (arrayPrefixes.get(prefix) ?? 0) + 1);
    }

    const sorted = [...arrayPrefixes.entries()].sort(
      (left, right) => right[1] - left[1],
    );
    for (const [pathStr] of sorted) {
      let current = parsed;
      for (const segment of pathStr.split(".").filter(Boolean)) {
        current = current?.[segment];
      }
      if (
        Array.isArray(current) &&
        current.length > 0 &&
        typeof current[0] === "object" &&
        current[0] !== null
      ) {
        return current.slice(0, maxRows);
      }
    }

    const candidates = [
      parsed?.data?.rows,
      parsed?.data?.list,
      parsed?.data?.data,
      parsed?.rows,
      parsed?.list,
    ];
    for (const candidate of candidates) {
      if (
        Array.isArray(candidate) &&
        candidate.length > 0 &&
        typeof candidate[0] === "object" &&
        candidate[0] !== null
      ) {
        return candidate.slice(0, maxRows);
      }
    }
    return [];
  } catch {
    return [];
  }
}

function evaluateTableExtraction() {
  function matchHeadersToBody(leafThs, bodyCells) {
    return bodyCells.map((td) => {
      const tdRect = td.getBoundingClientRect();
      let bestTh = null;
      let bestDist = Infinity;
      for (const th of leafThs) {
        const thRect = th.getBoundingClientRect();
        const dist = Math.abs(thRect.left - tdRect.left);
        if (dist < bestDist) {
          bestDist = dist;
          bestTh = th;
        }
      }
      if (bestDist > 50) {
        return "";
      }
      const cell = bestTh?.querySelector(".cell");
      return (
        cell?.textContent?.trim() ?? bestTh?.textContent?.trim() ?? ""
      );
    });
  }

  function tryExtractFromDoc(doc) {
    const elTable = doc.querySelector(".el-table");
    if (elTable) {
      const headerWrapper = elTable.querySelector(
        ".el-table__header-wrapper",
      );
      const bodyWrapper = elTable.querySelector(".el-table__body-wrapper");
      if (headerWrapper && bodyWrapper) {
        const firstBodyRow = bodyWrapper.querySelector("tbody tr");
        if (firstBodyRow) {
          const bodyCells = [...firstBodyRow.querySelectorAll("td")];
          const allThs = [...headerWrapper.querySelectorAll("thead th")];
          const leafThs = allThs.filter((th) => {
            const cs = parseInt(th.getAttribute("colspan") || "1", 10);
            return cs <= 1;
          });
          const headers = matchHeadersToBody(leafThs, bodyCells);
          const rows = [...bodyWrapper.querySelectorAll("tbody tr")]
            .slice(0, 3)
            .map((tr) =>
              [...tr.querySelectorAll("td")].map((td) => {
                const cell = td.querySelector(".cell");
                return (
                  cell?.textContent?.trim() ?? td.textContent?.trim() ?? ""
                );
              }),
            );
          if (headers.some((h) => h)) {
            return { headers, rows };
          }
        }
      }
    }

    const table = doc.querySelector("table");
    if (table) {
      const firstBodyRow = table.querySelector("tbody tr");
      if (firstBodyRow) {
        const bodyCells = [...firstBodyRow.querySelectorAll("td")];
        const allThs = [...table.querySelectorAll("thead th")];
        const leafThs = allThs.filter((th) => {
          const cs = parseInt(th.getAttribute("colspan") || "1", 10);
          return cs <= 1;
        });
        const headers = matchHeadersToBody(leafThs, bodyCells);
        const rows = [...table.querySelectorAll("tbody tr")]
          .slice(0, 3)
          .map((tr) =>
            [...tr.querySelectorAll("td")].map(
              (td) => td.textContent?.trim() ?? "",
            ),
          );
        if (headers.some((h) => h)) {
          return { headers, rows };
        }
      }
    }

    return null;
  }

  const mainResult = tryExtractFromDoc(document);
  if (mainResult) {
    return mainResult;
  }

  const iframes = document.querySelectorAll("iframe");
  for (const iframe of iframes) {
    try {
      const doc =
        iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) {
        continue;
      }
      const result = tryExtractFromDoc(doc);
      if (result) {
        return result;
      }
    } catch {
      continue;
    }
  }

  return { headers: [], rows: [] };
}

async function findTableFrame(page, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;

  while (Date.now() < deadline) {
    attempt++;

    for (const frame of page.frames()) {
      try {
        const el = await frame.$(".el-table, table");
        if (el) {
          return frame;
        }
      } catch {
        continue;
      }
    }

    for (const frame of page.frames()) {
      try {
        const iframeEls = await frame.$$("iframe");
        for (const iframeEl of iframeEls) {
          try {
            const childFrame = await iframeEl.contentFrame();
            if (!childFrame) {
              continue;
            }
            const el = await childFrame.$(".el-table, table");
            if (el) {
              return childFrame;
            }
          } catch {
            continue;
          }
        }
      } catch {
        continue;
      }
    }

    if (attempt <= 2) {
      const frameUrls = page
        .frames()
        .map((f) => f.url())
        .filter((u) => u && u !== "about:blank");
      console.log(
        `[progress] log|表格搜索第 ${attempt} 次未命中，共 ${frameUrls.length} 个有效 frame`,
      );
    }

    try {
      await page.waitForTimeout(1000);
    } catch {
      break;
    }
  }

  console.log(
    `[progress] log|${attempt} 次尝试后仍未通过 Playwright frame 找到表格`,
  );
  return null;
}

async function extractTableSnapshot(page) {
  const targetFrame = await findTableFrame(page, 10000);

  if (targetFrame) {
    try {
      await targetFrame.waitForSelector(
        ".el-table__body-wrapper tbody tr, table tbody tr",
        { timeout: 5000 },
      );
      await targetFrame.waitForTimeout(300);
    } catch {}

    const frameResult = await targetFrame
      .evaluate(evaluateTableExtraction)
      .catch(() => null);
    if (frameResult && frameResult.headers.length > 0) {
      return frameResult;
    }
  }

  return page
    .evaluate(evaluateTableExtraction)
    .catch(() => ({ headers: [], rows: [] }));
}

function shouldIgnoreTraceUrl(url) {
  return /gatewayconfig|getsystemtime|currentuser|information|querymemberstype|habitpersonality|message\/log|menu\/tree|window|getdefaultday|defaultdate/i.test(
    url,
  );
}

function filterRelevantTraces(traces, menuClickTime) {
  const afterMenu = traces.filter((trace) => {
    if (!["xhr", "fetch"].includes(trace.resourceType)) {
      return false;
    }
    if (shouldIgnoreTraceUrl(trace.url)) {
      return false;
    }
    return menuClickTime
      ? Date.parse(trace.startedAt) + 250 >= menuClickTime
      : true;
  });

  if (afterMenu.length > 0) {
    return afterMenu;
  }

  return traces.filter(
    (trace) =>
      ["xhr", "fetch"].includes(trace.resourceType) &&
      !shouldIgnoreTraceUrl(trace.url),
  );
}

async function loginTradePlatform({ marketId, username, proxyUrl }) {
  let lastResponse = null;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const timestamp = Date.now();
    const nonce = generateUuid();
    const message = `${CLIENT_ID}_${username}_${timestamp}`;
    const signature = generateHmac(message);

    const response = await requestJson(
      `${LOGIN_BASE_URL}/trade_platform_login/${marketId}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          account: username,
          timestamp,
          nonce,
          signature,
          proxies: proxyUrl,
          source: "Extension",
        }),
      },
    );

    if (response?.code === 200 && response?.data?.cookies) {
      console.log("[progress] platform|平台会话票据获取成功");
      return response.data.cookies;
    }

    lastResponse = response;
    await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
  }
  throw new Error(`trade_platform_login 失败: ${JSON.stringify(lastResponse)}`);
}

function parseCookieInput(cookies) {
  if (typeof cookies !== "string") {
    return cookies;
  }

  return cookies
    .split(/;\s*/)
    .filter(Boolean)
    .reduce((acc, pair) => {
      const [name, ...rest] = pair.split("=");
      if (name) {
        acc[name.trim()] = rest.join("=");
      }
      return acc;
    }, {});
}

async function applyCookies(context, origin, cookies) {
  const cookieObject = parseCookieInput(cookies);
  const entries = Object.entries(cookieObject)
    .filter(([name]) => name !== "expires")
    .map(([name, value]) => ({
      name,
      value: String(value),
      url: origin,
      secure: origin.startsWith("https://"),
      httpOnly: false,
      sameSite: "Lax",
    }));

  if (entries.length) {
    await context.addCookies(entries);
  }
}

function splitMenuPath(menuPath) {
  if (!menuPath) {
    return [];
  }
  const source = menuPath.includes("/")
    ? menuPath.split("/")
    : menuPath.split("-");
  return source.map((item) => item.trim()).filter(Boolean);
}

function isDisclosureCenterPath(segments) {
  return segments[0] === "披露中心";
}

async function postJsonInPage(page, url, data, headers = {}) {
  return await page.evaluate(
    async ({ requestUrl, payload, requestHeaders }) => {
      const response = await fetch(requestUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json;charset=UTF-8",
          ...requestHeaders,
        },
        body: JSON.stringify(payload),
      });
      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
    { requestUrl: url, payload: data, requestHeaders: headers },
  );
}

async function queryDisclosureTopMenus(page, origin, marketId) {
  const result = await postJsonInPage(
    page,
    `${origin}/px-settlement-infpubquery/ipHomeMenu/queryParent`,
    { marketId, pid: "1" },
    {
      currentroute: INFORMATION_DISCLOSURE_ROUTE,
      CurrentRoute: INFORMATION_DISCLOSURE_ROUTE,
      ClientTag: "OUTNET_BROWSE",
    },
  );
  return Array.isArray(result?.data) ? result.data : [];
}

async function queryDisclosureChildren(page, origin, marketId, levelOneGuid) {
  const result = await postJsonInPage(
    page,
    `${origin}/px-settlement-infpubquery/ipHomeMenu/changeInformationTypeIdNew`,
    { marketId, levelOneGuid },
    { currentroute: INFORMATION_DISCLOSURE_ROUTE },
  );
  return Array.isArray(result?.data) ? result.data : [];
}

function findNodeByLabelPath(nodes, labelPath) {
  if (!Array.isArray(nodes) || !labelPath.length) {
    return null;
  }
  const [head, ...rest] = labelPath;
  for (const node of nodes) {
    if (node?.label !== head) {
      continue;
    }
    if (!rest.length) {
      return node;
    }
    return findNodeByLabelPath(node.children || [], rest);
  }
  return null;
}

async function clickMenuByText(page, segment) {
  const exact = page.getByText(segment, { exact: true }).first();
  if (await exact.count()) {
    await exact.click({ timeout: 15_000 });
    return true;
  }

  const fuzzy = page.getByText(segment).first();
  if (await fuzzy.count()) {
    await fuzzy.click({ timeout: 15_000 });
    return true;
  }

  return false;
}

async function clickDisclosureTopMenu(page, segment) {
  const clicked = await page.evaluate((text) => {
    const menuItems = document.querySelectorAll(
      "ul.el-menu--horizontal li.el-menu-item",
    );
    for (const menu of Array.from(menuItems)) {
      const span = menu.querySelector("span");
      if (span?.textContent?.trim() === text) {
        menu.click();
        return true;
      }
    }
    return false;
  }, segment);

  if (clicked) {
    return true;
  }
  return clickMenuByText(page, segment);
}

async function waitForDisclosureTree(page) {
  try {
    await page
      .waitForSelector(".el-tree-node", { timeout: 10_000 })
      .catch(() => null);
    await page.waitForTimeout(500);
  } catch (err) {
    if (!isTargetClosedError(err)) {
      throw err;
    }
  }
}

async function expandDisclosureTreePath(page, menuTitle) {
  return page.evaluate((title) => {
    const nodes = document.querySelectorAll(".el-tree-node");
    for (const node of Array.from(nodes)) {
      const span = node.querySelector(
        "span[title], .asideTreeSpan, .custom-tree-node span",
      );
      const text =
        span?.textContent?.trim() || span?.getAttribute("title") || "";
      if (text === title || text.includes(title)) {
        if (!node.classList.contains("is-expanded")) {
          const expandIcon = node.querySelector(".el-tree-node__expand-icon");
          if (expandIcon && !expandIcon.classList.contains("is-leaf")) {
            expandIcon.click();
          }
        }
        return true;
      }
    }
    return false;
  }, menuTitle);
}

async function clickDisclosureLeafMenu(page, menuTitle) {
  return page.evaluate((title) => {
    const nodes = document.querySelectorAll(".el-tree-node");
    for (const node of Array.from(nodes)) {
      const span = node.querySelector(
        "span[title], .asideTreeSpan, .custom-tree-node span",
      );
      const text =
        span?.textContent?.trim() || span?.getAttribute("title") || "";
      if (text === title || text.includes(title)) {
        const content = node.querySelector(".el-tree-node__content");
        if (content) {
          content.click();
          return true;
        }
      }
    }
    return false;
  }, menuTitle);
}

async function clickAndCapturePopup(page, segment, logs) {
  const popupPromise = page
    .waitForEvent("popup", { timeout: 8_000 })
    .catch(() => null);
  const clicked = await clickMenuByText(page, segment);
  if (!clicked) {
    return { success: false, nextPage: page };
  }
  const popup = await popupPromise;
  if (popup) {
    await popup
      .waitForLoadState("domcontentloaded", { timeout: 15_000 })
      .catch(() => null);
    logs.push(`菜单 ${segment} 打开了新页面`);
    return { success: true, nextPage: popup };
  }
  return { success: true, nextPage: page };
}

async function gotoBestEffort(page, url, logs, label) {
  try {
    await page.goto(url, { waitUntil: "commit", timeout: 15_000 });
    await page
      .waitForLoadState("domcontentloaded", { timeout: 8_000 })
      .catch(() => null);
    logs.push(`${label} 打开成功: ${url}`);
  } catch (error) {
    if (isTargetClosedError(error)) {
      logs.push(`${label} 浏览器页面已关闭`);
      throw error;
    }
    logs.push(
      `${label} 打开失败: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function navigateStandardMenuPath(page, segments, logs) {
  const clicked = [];
  let lastClickedAt = 0;

  for (const segment of segments) {
    try {
      await page.waitForTimeout(600);
    } catch (err) {
      if (isTargetClosedError(err)) {
        logs.push("浏览器页面已关闭，停止菜单导航");
        break;
      }
      throw err;
    }
    const success = await clickMenuByText(page, segment);
    if (!success) {
      logs.push(`未找到菜单片段: ${segment}`);
      break;
    }
    clicked.push(segment);
    lastClickedAt = Date.now();
    console.log(`[progress] menu|已点击菜单 ${segment}`);
    logs.push(`已点击菜单: ${segment}`);
  }

  return { clicked, lastClickedAt, activePage: page };
}

async function navigateDisclosureCenterPath(
  page,
  origin,
  marketId,
  segments,
  logs,
) {
  const clicked = [];
  let activePage = page;
  let lastClickedAt = 0;
  const [, maybeLauncher, maybeTopLabel, ...remaining] = segments;
  const launcher = maybeLauncher === "综合查询" ? maybeLauncher : null;
  const topLabel = launcher ? maybeTopLabel : maybeLauncher;
  const restPath = launcher
    ? remaining
    : [maybeTopLabel, ...remaining].filter(Boolean);

  try {
    await gotoBestEffort(
      activePage,
      `${origin}${INFORMATION_DISCLOSURE_URL}`,
      logs,
      "信息披露页面",
    );
    await waitForDisclosureTree(activePage);
    logs.push("已直接打开信息披露平台页面");
    if (launcher) {
      clicked.push(launcher);
    }

    if (!topLabel) {
      return { clicked, lastClickedAt, activePage };
    }

    const topMenus = await queryDisclosureTopMenus(
      activePage,
      origin,
      marketId,
    ).catch((error) => {
      logs.push(
        `queryParent 查询失败: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    });
    if (topMenus.length) {
      logs.push(`queryParent 已返回 ${topMenus.length} 个披露中心一级菜单`);
    }

    const topMenu = topMenus.find((item) => item?.label === topLabel);
    if (!topMenu) {
      logs.push(`queryParent 未识别到一级菜单: ${topLabel}`);
    }

    await activePage.waitForTimeout(500);
    const topClicked = await clickDisclosureTopMenu(activePage, topLabel);
    if (topClicked) {
      clicked.push(topLabel);
      lastClickedAt = Date.now();
      console.log(`[progress] menu|已点击菜单 ${topLabel}`);
      logs.push(`已点击一级 tab: ${topLabel}`);
      await waitForDisclosureTree(activePage);
    } else {
      logs.push(`未找到一级 tab: ${topLabel}`);
    }

    if (!restPath.length) {
      return { clicked, lastClickedAt, activePage };
    }

    if (topMenu?.guid) {
      const children = await queryDisclosureChildren(
        activePage,
        origin,
        marketId,
        topMenu.guid,
      ).catch((error) => {
        logs.push(
          `changeInformationTypeIdNew 查询失败: ${error instanceof Error ? error.message : String(error)}`,
        );
        return [];
      });
      if (children.length) {
        logs.push(`已拉取一级菜单 ${topLabel} 的子节点`);
      }

      const targetNode = findNodeByLabelPath(children, restPath);
      if (targetNode) {
        logs.push(`菜单树已识别目标节点: ${restPath.join(" > ")}`);
      } else {
        logs.push(`菜单树未完全识别目标节点: ${restPath.join(" > ")}`);
      }
    }

    for (let index = 0; index < restPath.length; index += 1) {
      const segment = restPath[index];
      const isLast = index === restPath.length - 1;
      await activePage.waitForTimeout(400);
      const success = isLast
        ? await clickDisclosureLeafMenu(activePage, segment)
        : await expandDisclosureTreePath(activePage, segment);
      if (!success) {
        logs.push(`未找到左侧菜单: ${segment}`);
        break;
      }
      clicked.push(segment);
      lastClickedAt = Date.now();
      console.log(`[progress] menu|已点击菜单 ${segment}`);
      logs.push(
        isLast
          ? `已点击左侧叶子菜单: ${segment}`
          : `已展开左侧菜单: ${segment}`,
      );
      if (isLast) {
        await waitForNetworkSettle(activePage, 6_000, 1_200);
      } else {
        await activePage.waitForTimeout(300);
      }
    }
  } catch (err) {
    if (isTargetClosedError(err)) {
      logs.push("浏览器页面已关闭，停止菜单导航");
    } else {
      throw err;
    }
  }

  return { clicked, lastClickedAt, activePage };
}

async function navigateMenuPath(page, origin, marketId, menuPath, logs) {
  const segments = splitMenuPath(menuPath);
  if (!segments.length) {
    return { clicked: [], lastClickedAt: 0, activePage: page };
  }
  if (isDisclosureCenterPath(segments)) {
    return navigateDisclosureCenterPath(page, origin, marketId, segments, logs);
  }
  return navigateStandardMenuPath(page, segments, logs);
}

async function openDashboardAndCapture({
  platformUrl,
  marketId,
  cookies,
  menuPath,
  featureName,
  outputFields = [],
}) {
  const origin = platformUrl.startsWith("http")
    ? platformUrl
    : `https://${platformUrl}`;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1600, height: 1000 },
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
    locale: "zh-CN",
  });
  const traces = [];
  const logs = [];
  const traceMaps = new WeakMap();
  const tracedPages = new WeakSet();
  let sessionExpired = false;

  function registerTraceListeners(targetPage) {
    if (tracedPages.has(targetPage)) {
      return;
    }
    tracedPages.add(targetPage);
    const traceMap = new Map();
    traceMaps.set(targetPage, traceMap);

    targetPage.on("request", (request) => {
      const resourceType = request.resourceType();
      if (!["xhr", "fetch", "document"].includes(resourceType)) {
        return;
      }
      let requestBody = null;
      try {
        requestBody = request.postData() ?? null;
      } catch {}
      const item = {
        url: request.url(),
        method: request.method(),
        resourceType,
        requestBody,
        startedAt: new Date().toISOString(),
        responseFieldPaths: [],
        matchedFields: [],
        score: 0,
      };
      traceMap.set(request, item);
      traces.push(item);
    });

    targetPage.on("response", async (response) => {
      const request = response.request();
      const item = traceMap.get(request);
      if (!item) {
        return;
      }
      item.status = response.status();
      item.finishedAt = new Date().toISOString();
      item.contentType = response.headers()["content-type"] ?? "";
      if (response.status() === 401) {
        sessionExpired = true;
      }
      if (!["xhr", "fetch"].includes(item.resourceType)) {
        return;
      }
      const contentLength = Number(response.headers()["content-length"] || 0);
      if (contentLength > MAX_RESPONSE_BODY_SIZE) {
        item.failureText = `response too large (${contentLength} bytes), skipped`;
        return;
      }
      try {
        const bodyText = await withTimeout(response.text(), 5_000, null);
        if (bodyText === null) {
          item.failureText = "response.text() timed out after 5s";
          return;
        }
        if (bodyText && !sessionExpired) {
          try {
            const bodyJson = JSON.parse(bodyText);
            if (
              bodyJson?.status === 401 ||
              bodyJson?.data?.status === 401 ||
              bodyJson?.code === 401
            ) {
              sessionExpired = true;
            }
          } catch {}
        }
        const parsed = parseResponseBody(bodyText, item.contentType);
        item.responseBodySnippet = parsed.responseBodySnippet;
        item.responseFieldPaths = parsed.responseFieldPaths;
      } catch (error) {
        item.failureText =
          error instanceof Error ? error.message : String(error);
      }
    });

    targetPage.on("requestfailed", (request) => {
      const item = traceMap.get(request);
      if (!item) {
        return;
      }
      item.failureText = request.failure()?.errorText;
      item.finishedAt = new Date().toISOString();
    });
  }

  context.on("page", registerTraceListeners);
  const page = await context.newPage();
  registerTraceListeners(page);

  let activePage = page;
  let menuNavigation = [];
  let lastClickedAt = 0;
  let tableSnapshot = { headers: [], rows: [] };

  try {
    await applyCookies(context, origin, cookies);

    try {
      await gotoBestEffort(page, origin, logs, "根页面");
      await page.evaluate((objPath) => {
        window.localStorage.setItem("objPath", objPath);
      }, LOCAL_STORAGE_PATH);
      await gotoBestEffort(page, `${origin}/#/dashboard`, logs, "Dashboard");
      await page.waitForTimeout(1_000);

      const navResult = await navigateMenuPath(
        page,
        origin,
        marketId,
        menuPath,
        logs,
      );
      menuNavigation = navResult.clicked;
      lastClickedAt = navResult.lastClickedAt;
      activePage = navResult.activePage;
      if (menuNavigation.length) {
        await waitForNetworkSettle(activePage, 8_000, 1_500);
      }

      console.log("[progress] analyze|正在分析接口与字段匹配");

      tableSnapshot = await extractTableSnapshot(activePage);
      logs.push(
        `DOM 表格提取: ${tableSnapshot.headers.length} 列, ${tableSnapshot.rows.length} 行`,
      );
    } catch (navError) {
      if (isTargetClosedError(navError)) {
        logs.push("浏览器页面已关闭，使用已捕获的数据继续分析");
        console.log("[progress] log|浏览器页面已关闭，使用已捕获的数据继续");
      } else {
        throw navError;
      }
    }

    const relevantTraces = filterRelevantTraces(traces, lastClickedAt);
    logs.push(`进入目标菜单后共捕获 ${relevantTraces.length} 条候选请求`);
    const scoredTraces = relevantTraces.map((trace) =>
      scoreTrace(trace, outputFields, featureName, menuPath, lastClickedAt),
    );
    scoredTraces.sort((left, right) => right.score - left.score);
    if (sessionExpired) {
      logs.push("检测到 401 会话过期");
    }

    const fullSuggestedTrace = scoredTraces[0] ?? null;
    const suggestedTraceDataRows = fullSuggestedTrace
      ? extractDataRows(fullSuggestedTrace)
      : [];
    if (suggestedTraceDataRows.length) {
      logs.push(
        `已从最优接口提取 ${suggestedTraceDataRows.length} 行数据用于字段映射`,
      );
    }
    const suggestedRequestBody =
      fullSuggestedTrace?.requestBody ?? undefined;

    let finalUrl = "";
    try {
      finalUrl = activePage.url();
    } catch {
      finalUrl = `${origin}/#/dashboard`;
    }

    return {
      finalUrl,
      traces: scoredTraces,
      logs,
      menuNavigation,
      sessionExpired,
      tableSnapshot,
      suggestedTraceDataRows,
      suggestedRequestBody,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function buildResult({
  tokenOk,
  selectedAccount,
  selectedAccountName,
  finalUrl,
  menuPath,
  menuNavigation,
  traces,
  logs,
  sessionExpired = false,
  cookies = null,
  tableSnapshot = { headers: [], rows: [] },
  suggestedTraceDataRows = [],
  suggestedRequestBody,
}) {
  const usefulTraces = selectUsefulTraces(traces);
  const suggestedTrace =
    usefulTraces.find((item) => item.score > 0) ?? usefulTraces[0] ?? null;
  const pageOk =
    finalUrl.includes("#/dashboard") ||
    finalUrl.includes(INFORMATION_DISCLOSURE_ROUTE);
  return {
    success: tokenOk && pageOk && !sessionExpired,
    tokenOk,
    dashboardOk: pageOk,
    selectedAccount,
    selectedAccountName,
    finalUrl,
    screenshotPath: undefined,
    menuPath,
    menuNavigation,
    traces: [],
    suggestedTrace: suggestedTrace ? compactTrace(suggestedTrace) : null,
    logs: logs.slice(-8),
    rawOutput: "",
    sessionExpired,
    cookies,
    tableSnapshot,
    suggestedTraceDataRows,
    suggestedRequestBody,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const luminUser = requireArg(args, "lumin-user");
  const luminPass = requireArg(args, "lumin-pass");
  const platformUrl = requireArg(args, "platform-url");
  const marketId = requireArg(args, "market-id");
  const username = requireArg(args, "username");
  const menuPath = args["menu-path"] || "";
  const featureName = args["feature-name"] || "";
  const cookiesJson = args["cookies-json"] || "";
  const outputFields = (args["output-fields"] || "")
    .split(/\n|,|，|、/)
    .map((item) => item.trim())
    .filter(Boolean);

  let cookies;
  let selectedAccount = username;
  let selectedAccountName = username;

  if (cookiesJson) {
    cookies = JSON.parse(cookiesJson);
    console.log("[progress] auth|复用已缓存的登录会话");
    console.log("[progress] account|使用缓存账号 " + username);
    console.log("[progress] platform|跳过平台登录，使用缓存 cookie");
  } else {
    const { token } = await loginLumin({ luminUser, luminPass });
    console.log(`[token-ok] ${luminUser}`);

    const { account } = await resolveAccount({ token, marketId, username });
    console.log(
      `[selected-account] ${marketId}/${account.account} (${account.accountName})`,
    );
    selectedAccount = account.account;
    selectedAccountName = account.accountName;

    cookies = await loginTradePlatform({
      marketId,
      username: account.account,
      proxyUrl: `http://${account.proxyAccount}:${account.proxyPwd}@${account.proxyIp}:${account.proxyPort}`,
    });
  }

  const browserResult = await openDashboardAndCapture({
    platformUrl,
    marketId,
    cookies,
    menuPath,
    featureName,
    outputFields,
  });

  const result = buildResult({
    tokenOk: true,
    selectedAccount,
    selectedAccountName,
    finalUrl: browserResult.finalUrl,
    menuPath,
    menuNavigation: browserResult.menuNavigation,
    traces: browserResult.traces,
    logs: browserResult.logs,
    sessionExpired: browserResult.sessionExpired,
    cookies,
    tableSnapshot: browserResult.tableSnapshot,
    suggestedTraceDataRows: browserResult.suggestedTraceDataRows,
    suggestedRequestBody: browserResult.suggestedRequestBody,
  });

  if (args.json === "true") {
    console.log(`[json]${JSON.stringify(result)}`);
  }
}

const scriptTimer = setTimeout(() => {
  console.error(
    `[progress] error|脚本超时（${SCRIPT_TIMEOUT_MS / 1000}s），强制退出`,
  );
  process.exit(2);
}, SCRIPT_TIMEOUT_MS);
scriptTimer.unref();

main()
  .then(() => {
    clearTimeout(scriptTimer);
    process.exit(0);
  })
  .catch((error) => {
    clearTimeout(scriptTimer);
    const message =
      error instanceof Error
        ? `${error.message}\n${error.stack ?? ""}`
        : String(error);
    console.error(message);
    process.exit(1);
  });
