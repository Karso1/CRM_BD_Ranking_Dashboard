"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

export function SecurityPanel({ accounts, lang, title }: {
  accounts: boolean;
  lang: "en" | "zh";
  title: string;
}) {
  const { resolvedTheme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => () => observer.current?.disconnect(), []);

  useEffect(() => {
    const body = frame.current?.contentDocument?.body;
    if (body && resolvedTheme) body.dataset.panel = resolvedTheme;
  }, [resolvedTheme]);

  function resize() {
    observer.current?.disconnect();
    const element = frame.current;
    const body = element?.contentDocument?.body;
    if (!element || !body) return;
    if (resolvedTheme) body.dataset.panel = resolvedTheme;
    const update = () => { element.style.height = `${Math.ceil(body.getBoundingClientRect().height)}px`; };
    if (element.getBoundingClientRect().top < 0) element.scrollIntoView({ block:"start" });
    observer.current = new ResizeObserver(update);
    observer.current.observe(body);
    update();
  }

  const path = accounts ? "/security/accounts" : "/security";
  return <iframe ref={frame} className="security-panel-frame" title={title}
    src={`${path}?lang=${lang}&panel=system`} onLoad={resize}/>;
}
