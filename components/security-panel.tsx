"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";

export function SecurityPanel({ accounts, active, refresh, lang, title }: {
  accounts: boolean;
  active: boolean;
  refresh: number;
  lang: "en" | "zh";
  title: string;
}) {
  const { resolvedTheme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const loadedAt = useRef(0);
  const transient = useRef(false);
  const previousRefresh = useRef(refresh);
  const [loading,setLoading] = useState(true);
  const [revision,setRevision] = useState(0);
  const path = accounts ? "/security/accounts" : "/security";
  useEffect(() => () => observer.current?.disconnect(), []);

  useEffect(() => {
    const body = frame.current?.contentDocument?.body;
    if (body && resolvedTheme) body.dataset.panel = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    if (!active) {
      // Keep navigation warm, but never retain typed credentials or one-time secrets on a hidden page.
      frame.current?.contentDocument?.querySelectorAll<HTMLInputElement>('input[type="password"],input[autocomplete="one-time-code"]').forEach(input=>{input.value="";});
      if (frame.current?.contentDocument?.querySelector('[data-temporary-password],[data-setup-key]')) {
        transient.current=true;
        if(frame.current)frame.current.src="about:blank";
      }
      return;
    }
    const requested=refresh!==previousRefresh.current;
    previousRefresh.current=refresh;
    if (requested || transient.current || (loadedAt.current>0 && Date.now()-loadedAt.current>30_000)) {
      transient.current=false;
      setLoading(true);
      setRevision(value=>value+1);
    }
  }, [active,refresh]);

  function resize() {
    observer.current?.disconnect();
    const element = frame.current;
    const body = element?.contentDocument?.body;
    if (!element || !body || element.contentDocument?.URL === "about:blank") return;
    loadedAt.current=Date.now();
    setLoading(false);
    if (resolvedTheme) body.dataset.panel = resolvedTheme;
    const update = () => {
      if(element.getClientRects().length)element.style.height = `${Math.ceil(body.getBoundingClientRect().height)}px`;
    };
    if (active && element.getBoundingClientRect().top < 0) element.scrollIntoView({ block:"start" });
    observer.current = new ResizeObserver(update);
    observer.current.observe(body);
    update();
  }

  return <div aria-busy={loading}>
    {loading&&<p className="sync-status" role="status">{lang==="zh"?"正在加载…":"Loading…"}</p>}
    <iframe key={revision} ref={frame} className="security-panel-frame" title={title}
      src={`${path}?lang=${lang}&panel=system`} onLoad={resize}/>
  </div>;
}
