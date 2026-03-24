import crypto, { constants as cryptoConstants } from 'node:crypto';
import type { LuminDirectoryInput, LuminDirectoryResult, LuminMarketDirectory } from '../../shared/types.js';

const LOGIN_BASE_URL = 'https://trade-automation.lumin-ai.cn';
const LUMIN_TOOLS_BACKEND_URL = `${LOGIN_BASE_URL}/lumin-tools-backend/v1`;
const LUMIN_SSO_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3FowrY7xqYv0soW98dEdH0FO2RNS8w+pzH0jnrGFRDP5lAb3nKPbPRlL6wMOlBIJohU/feLW42YX+EfWfeWqb2yUqYglGZdUG+c3yUegB4SMG/eXxNybXUe6Xkk8n80NVlR0jLeFUSCSU0HeRlida2mOAttpjhEBdjkXzHcH2jpbkh1edDJ7fCtOSJ2fFrcQ22fIVEfQK6zQAZ5ry3T5671vbQwH4fQV6Ubb264DY8cnBHzciBcaASApaY+hE+TGxkCEtxxmxc3t1EPRtgs0e77LrJ7/ut3OYQOprZ9HTWRY55aqeiRNH+GlV4o5jHtv618FtyPMkerQM8vSsMmecwIDAQAB';

function generateRandomKey(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function toPemPublicKey(publicKey: string) {
  const chunks = publicKey.match(/.{1,64}/g);
  if (!chunks) {
    throw new Error('公钥格式不正确');
  }
  return `-----BEGIN PUBLIC KEY-----\n${chunks.join('\n')}\n-----END PUBLIC KEY-----`;
}

function encryptByPublicKey(data: string, publicKey: string) {
  const pem = toPemPublicKey(publicKey);
  return crypto
    .publicEncrypt(
      {
        key: pem,
        padding: cryptoConstants.RSA_PKCS1_PADDING,
      },
      Buffer.from(data, 'utf8'),
    )
    .toString('base64');
}

function encryptWithAes(message: string, key: string) {
  const normalizedKey = Buffer.from(key.padEnd(32, '\0').slice(0, 32), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-ecb', normalizedKey, null);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(message, 'utf8'), cipher.final()]).toString('base64');
}

async function requestJson(url: string, options: RequestInit = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(`请求失败 ${response.status} ${url}\n${JSON.stringify(payload)}`);
  }
  return payload;
}

async function loginLumin(input: LuminDirectoryInput) {
  const randomKey = generateRandomKey(32);
  const base64Key = Buffer.from(randomKey, 'utf8').toString('base64');
  const encryptedBody = encryptWithAes(
    JSON.stringify({ username: input.luminUser, password: input.luminPass }),
    randomKey,
  );
  const encryptKey = encryptByPublicKey(base64Key, LUMIN_SSO_PUBLIC_KEY);

  const response = await requestJson(`${LUMIN_TOOLS_BACKEND_URL}/lumin/auth/doLogin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Type': 'dashboard',
    },
    body: JSON.stringify({
      encrypted_body: encryptedBody,
      encrypt_key: encryptKey,
      username: input.luminUser,
    }),
  });

  const token = response?.data?.accessToken as string | undefined;
  if (!token) {
    throw new Error(`Lumin 登录失败: ${JSON.stringify(response)}`);
  }
  return token;
}

function normalizeMarkets(rawMarkets: any[]): LuminMarketDirectory[] {
  return rawMarkets
    .map((market) => ({
      marketId: String(market.marketId ?? ''),
      marketName: String(market.marketName ?? market.marketId ?? ''),
      marketUrl: String(market.marketUrl ?? ''),
      marketHost: String(market.marketHost ?? market.marketUrl ?? ''),
      accountProxyList: Array.isArray(market.accountProxyList)
        ? market.accountProxyList.map((account: any) => ({
            account: String(account.account ?? ''),
            accountName: String(account.accountName ?? account.account ?? ''),
            accountType: typeof account.accountType === 'number' ? account.accountType : undefined,
            loginEnabled: account.loginEnabled !== false,
            sourceMarketId: account.sourceMarketId ? String(account.sourceMarketId) : undefined,
            proxyIp: account.proxyIp ? String(account.proxyIp) : undefined,
            proxyPort: account.proxyPort ? String(account.proxyPort) : undefined,
            proxyAccount: account.proxyAccount ? String(account.proxyAccount) : undefined,
            proxyPwd: account.proxyPwd ? String(account.proxyPwd) : undefined,
          }))
        : [],
    }))
    .filter((market) => market.marketId && market.marketName);
}

export async function fetchLuminDirectory(input: LuminDirectoryInput): Promise<LuminDirectoryResult> {
  const token = await loginLumin(input);
  const response = await requestJson(`${LUMIN_TOOLS_BACKEND_URL}/proxy/list`, {
    method: 'POST',
    headers: {
      Authorization: token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ source: 'Dashboard' }),
  });

  return {
    markets: normalizeMarkets(Array.isArray(response?.data) ? response.data : []),
    fetchedAt: new Date().toISOString(),
  };
}
