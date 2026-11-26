import {createPrivateKey, randomBytes, sign} from "node:crypto";
import {constants} from "node:fs";
import {open} from "node:fs/promises";

const environment = process.argv[3] ?? 'staging';
if (!['staging','production'].includes(environment)) throw new Error('Invalid environment');
const site = environment === 'production' ? 'https://upaydashboard.com' : 'https://staging.upaydashboard.com';
const endpoint = site + '/recover/device';
const errors = {
  "not-found": "本机恢复凭据未获授权，请联系网站维护人。",
  "request-expired": "本机时间和网站不同步，请开启系统自动校时后重试。",
  "already-used": "这次请求已处理，请重新打开恢复程序。",
  "rate-limited": "操作过于频繁，请等一分钟再试。",
  unavailable: "网站暂时无法恢复主账号，请联系维护人。",
};

let key;
try {
  const file = await open(process.argv[2], constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error();
    key = createPrivateKey(await file.readFile());
    if (key.asymmetricKeyType !== "ed25519") throw new Error();
  } finally {
    await file.close();
  }
} catch {
  console.error("无法读取本机恢复凭据，请联系网站维护人。");
  process.exit(1);
}

const timestamp = String(Date.now());
const nonce = randomBytes(16).toString("base64url");
const payload = Buffer.from(`UPay/${environment}/primary-recovery/v1\n${timestamp}\n${nonce}`);
const signature = sign(null,payload,key).toString("base64url");

try {
  const response = await fetch(endpoint,{
    method:"POST",
    redirect:"error",
    signal:AbortSignal.timeout(15000),
    headers:{
      "UPay-Recovery-Time":timestamp,
      "UPay-Recovery-Nonce":nonce,
      "UPay-Recovery-Signature":signature,
    },
  });
  const result = await response.json();
  if (!response.ok) {
    console.error(errors[result.error] ?? errors.unavailable);
    process.exitCode = 1;
  } else if (typeof result.username === "string" && /^[\p{L}\p{N}._@+\-]{1,64}$/u.test(result.username)
      && typeof result.temporary === "string" && /^[A-Za-z0-9_-]{43}$/.test(result.temporary)) {
    console.log(`\n恢复完成\n账号：${result.username}\n临时密码：${result.temporary}`);
    console.log("\n请先复制临时密码。它在 1 小时内有效。");
    console.log(`打开 ${site}/ 登录，绑定新验证器并改密。`);
  } else {
    throw new Error();
  }
} catch {
  console.error("未能确认恢复结果。检查网络后可重新运行此程序，重新运行会生成新的临时密码。");
  process.exitCode = 1;
}
