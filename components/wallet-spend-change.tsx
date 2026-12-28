"use client";

import {useMemo, useState, type FormEvent} from "react";
import {changeGroups, readProfileBatch, shiftDay, spendingChanges, type ChangeGroup, type Profile, type ProfileBatch, type ProfileMeta, type SpendChange} from "@/lib/wallet-profile-batch";

const windows = [7, 14, 30];
const pageSize = 15;
const statuses = ["review", "contacted", "closed"] as const;
type Status = typeof statuses[number];
type Note = {at: string; status: Status; text: string; end: string; days: number};
type Translate = (zh: string, en: string) => string;
const amount = (value: number) => value.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const change = (value: number) => value > 0 ? "+" + amount(value) : amount(value);
const statusLabel = (status: Status, t: Translate) => ({
  review: t("待核查", "To review"),
  contacted: t("已跟进", "Contacted"),
  closed: t("已完成", "Closed"),
})[status];

function FollowUp({row, t, keyPrefix, end, days}: {row: SpendChange; t: Translate; keyPrefix: string; end: string; days: number}) {
  const storageKey = "upay-clm:wallet-followups:v1:" + keyPrefix + ":" + row.uid;
  const [text, setText] = useState("");
  const [status, setStatus] = useState<Status>("review");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const [revision, refreshNotes] = useState(0);
  const notes = useMemo(() => {
    try {
      const raw: Note[] = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }, [storageKey, revision]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || body.length > 500) return;
    setError(false);
    setSaved(false);
    try {
      const current: Note[] = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      const next: Note = {at: new Date().toISOString(), status, text: body, end, days};
      window.localStorage.setItem(storageKey, JSON.stringify([next, ...current]));
      setText("");
      setSaved(true);
      refreshNotes(n => n + 1);
    } catch {
      setError(true);
    }
  }

  return <div className="clm-followup">
    <h3>{t("跟进记录", "Follow-up history")}</h3>
    <small>{t("记录保存在当前浏览器。使用共享设备时，请勿录入客户联系方式、凭据或其他敏感信息。", "Notes are saved in this browser. On shared devices, avoid contact details, credentials or other sensitive information.")}</small>
    <form onSubmit={save}>
      <label>{t("跟进状态", "Follow-up status")} <select value={status} onChange={event => setStatus(event.target.value as Status)}>
        {statuses.map(value => <option value={value} key={value}>{statusLabel(value, t)}</option>)}
      </select></label>
      <label>{t("本次跟进内容", "Follow-up note")}<textarea required maxLength={500} rows={3} value={text} onChange={event => setText(event.target.value)} /></label>
      <div className="lc-row">
        <button type="submit" disabled={!text.trim()}>{t("保存跟进", "Save follow-up")}</button>
        <span role="status">{error ? t("保存失败，内容仍保留在输入框。", "Save failed. Your draft is still here.") : saved ? t("已保存到当前浏览器。", "Saved in this browser.") : ""}</span>
      </div>
    </form>
    {notes.length ? <ul>{notes.map((note, idx) => <li key={note.at + idx}>
      <b>{statusLabel(note.status, t)}</b> · <time dateTime={note.at}>{new Date(note.at).toLocaleString()}</time>
      <small> · {note.end} / {note.days}{t(" 天窗口", "-day window")}</small>
      <p>{note.text}</p>
    </li>)}</ul> : <p>{t("暂无跟进记录。", "No follow-up notes yet.")}</p>}
  </div>;
}

function demoProfiles(end: string): Profile[] {
  return [
    ["DEMO-001", "", "BD A", "Alpha", "parent", null, [], [[shiftDay(end, -33), 4, 16000], [shiftDay(end, -17), 3, 12000], [shiftDay(end, -8), 4, 7000], [shiftDay(end, -3), 2, 2500]], []],
    ["DEMO-002", "", "BD B", "Beta", "master", null, [], [[shiftDay(end, -34), 2, 2400], [shiftDay(end, -16), 1, 500], [shiftDay(end, -9), 2, 450]], []],
    ["DEMO-003", "", "", "", "unmapped", null, [], [[shiftDay(end, -6), 2, 1200]], []],
  ];
}

export function WalletSpendChange({lang, end, meta, ranges}: {
  lang: string; end: string; meta: ProfileMeta;
  ranges: Record<string, {amount: number; previousAmount?: number; both?: number; paused?: number; newOnly?: number}>;
}) {
  const t: Translate = (zh, en) => lang === "zh" ? zh : en;
  const [days, setDays] = useState(30);
  const [batch, setBatch] = useState<ProfileBatch | null>(null);
  const [fileState, setFileState] = useState<"idle" | "reading" | "error">("idle");
  const [group, setGroup] = useState<ChangeGroup | "">("");
  const [query, setQuery] = useState("");
  const [bd, setBd] = useState("");
  const [page, setPage] = useState(0);
  const [selectedUid, setSelectedUid] = useState("");
  const [downOnly, setDownOnly] = useState(false);
  const start = shiftDay(end, 1 - days);
  const priorStart = shiftDay(start, -days);
  const priorEnd = shiftDay(start, -1);
  const current = ranges[start + "/" + end];
  const priorAmount = current?.previousAmount;
  const delta = priorAmount === undefined ? undefined : current.amount - priorAmount;
  const rows = useMemo(() => spendingChanges(batch?.rows ?? demoProfiles(end), end, days), [batch, end, days]);
  const groups = useMemo(() => changeGroups.map(value =>
    rows.reduce((acc, row) => row.group === value ? {count: acc.count + 1, delta: acc.delta + row.delta} : acc, {count: 0, delta: 0})
  ), [rows]);
  const owners = useMemo(() => [...new Set(rows.map(row => row.bd).filter(Boolean))].sort(), [rows]);
  const filtered = rows.filter(row =>
    (!group || row.group === group) && (!downOnly || row.delta < 0) &&
    (!bd || (bd === "?" ? !row.bd : row.bd === bd)) &&
    (!query.trim() || row.uid.toLowerCase() === query.trim().toLowerCase()));
  const row = filtered.find(item => item.uid === selectedUid);
  const labels = {
    both: t("两期均有消费", "Both periods"),
    prior: t("仅上期消费", "Prior period only"),
    current: t("仅本期消费", "Current period only"),
  };
  const pending = t("待核对", "Unassigned");
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  function resetView() {
    setPage(0);
    setSelectedUid("");
  }

  async function load(file: File) {
    setFileState("reading");
    try {
      setBatch(await readProfileBatch(file, end, meta));
      setQuery("");
      setBd("");
      resetView();
      setFileState("idle");
    } catch {
      setFileState("error");
    }
  }

  return <>
    <div className="lc-row">
      <div><strong>{t("消费变化分析", "Spending change analysis")}</strong></div>
      <div>{windows.map(daysValue => <button key={daysValue} aria-pressed={days === daysValue} onClick={() => {setDays(daysValue);setBd("");resetView()}}>
        {daysValue}{t(" 天", " days")}
      </button>)}</div>
    </div>
    <p>{t("本期", "Current")} {start} – {end} · {t("前期", "Prior")} {priorStart} – {priorEnd} · UTC+8</p>
    <div className="lc-cards">
      <article>{t("本期消费 · USDT", "Current spend · USDT")}<strong>{current ? amount(current.amount) : "—"}</strong></article>
      <article>{t("前期消费 · USDT", "Prior spend · USDT")}<strong>{priorAmount === undefined ? "—" : amount(priorAmount)}</strong></article>
      <article>{t("净变化 · USDT", "Net change · USDT")}<strong>{delta === undefined ? "—" : change(delta)}</strong>
        {delta !== undefined && !!priorAmount && <small>{(100 * delta / priorAmount).toFixed(2)}%</small>}
      </article>
    </div>
    <article>
      <div className="lc-row">
        <h2>{batch ? t("本机真实明细", "Real details from local file") : t("模拟明细", "Sample details")}</h2>
        {batch ? <button onClick={() => {setBatch(null);setQuery("");setBd("");resetView()}}>{t("清除本机明细", "Clear local details")}</button> :
          <label className="seg-load">{t("读取本机画像", "Open local profiles")}<input type="file" accept=".json" disabled={fileState === "reading"} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void load(file);
          }} /></label>}
      </div>
      {!batch && <p>{t("上方是实际汇总。下方用模拟数据演示操作。查看真实 UID 请选择 ", "Actual totals above. Sample rows below. To see real UIDs, select ")}<code>UPW-360-{end}.json</code></p>}
      <p role="status">{fileState === "reading" ? t("正在核对文件…", "Verifying file…") :
        fileState === "error" ? t("文件与当前批次不符。请选择对应日期的画像文件。", "File mismatch. Choose the profile file for this batch.") : ""}</p>
      <div className="lc-cards">
        {changeGroups.map((value, idx) => <button className="clm-change-group" type="button" key={value} aria-pressed={group === value}
          onClick={() => {setGroup(group === value ? "" : value);resetView()}}>
          <span>{labels[value]}</span><strong>{change(groups[idx].delta)} USDT</strong>
          <small>{groups[idx].count} {t("人", "users")}</small>
        </button>)}
      </div>
      <div className="lc-row segment-tools">
        <input type="search" aria-label="UID" placeholder={t("输入完整 UID", "Exact UID")} value={query} onChange={event => {setQuery(event.target.value);resetView()}} />
        <select aria-label="BD" value={bd} onChange={event => {setBd(event.target.value);resetView()}}>
          <option value="">{t("全部 BD", "All BDs")}</option>
          <option value="?">{pending}</option>
          {owners.map(owner => <option key={owner}>{owner}</option>)}
        </select>
        <label><input type="checkbox" checked={downOnly} onChange={event => {setDownOnly(event.target.checked);resetView()}} /> {t("只看金额下降", "Declines only")}</label>
        <small>{filtered.length} {t("条结果 · 按金额变化升序", "results · lowest change first")}</small>
      </div>
      <div className="clm-table"><table>
        <thead><tr><th>UID</th><th>BD</th><th>{t("代理", "Agent")}</th><th>{t("前期 USDT", "Prior USDT")}</th><th>{t("本期 USDT", "Current USDT")}</th><th>{t("变化 USDT", "Change USDT")}</th></tr></thead>
        <tbody>{filtered.slice(page * pageSize, (page + 1) * pageSize).map(item => <tr key={item.uid}>
          <td><button type="button" aria-pressed={selectedUid === item.uid} onClick={() => {
            setSelectedUid(item.uid);
            requestAnimationFrame(() => document.getElementById("clm-followup-panel")?.focus());
          }}>{item.uid}</button></td>
          <td>{item.bd || pending}</td><td>{item.agent || "—"}</td>
          <td>{amount(item.prior)}</td><td>{amount(item.current)}</td><td>{change(item.delta)}</td>
        </tr>)}</tbody>
      </table></div>
      {!filtered.length && <p>{t("没有符合筛选条件的用户。", "No matching users.")}</p>}
      <div className="lc-row">
        <button disabled={!page} onClick={() => setPage(n => n - 1)}>{t("上一页", "Previous page")}</button>
        <span>{page + 1} / {totalPages}</span>
        <button disabled={page + 1 >= totalPages} onClick={() => setPage(n => n + 1)}>{t("下一页", "Next page")}</button>
      </div>
    </article>
    {row && <article id="clm-followup-panel" tabIndex={-1}>
      <div className="lc-row"><h2>UID {row.uid}</h2><b>{labels[row.group]}</b></div>
      <p>BD {row.bd || pending} · {t("代理", "Agent")} {row.agent || "—"} · {t("变化", "Change")} {change(row.delta)} USDT</p>
      <p>{amount(row.prior)} → {amount(row.current)} USDT {row.prior > 0 && <> · {(100 * row.delta / row.prior).toFixed(2)}%</>}</p>
      <FollowUp key={row.uid} keyPrefix={batch ? "real" : "demo"} row={row} t={t} end={end} days={days} />
    </article>}
  </>;
}
