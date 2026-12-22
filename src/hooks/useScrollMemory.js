import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { persist, recall, remember } from "../lib/scrollMemory.js";

const GIVE_UP_AFTER = 5000;

const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;
const jumpTo = (top) => window.scrollTo({ top, left: 0, behavior: "instant" });

/*
 * New page: start at the top. Back, forward or refresh: return to where the visitor was, waiting for
 * the page to be tall enough when the store is still loading. Filter changes (same page) don't move it.
 */
export default function useScrollMemory() {
  const { key, pathname, hash } = useLocation();
  const type = useNavigationType();
  const lastPath = useRef(null);

  useEffect(() => {
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const onHide = () => document.visibilityState === "hidden" && persist();
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.history.scrollRestoration = before;
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  useLayoutEffect(() => {
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    const saved = type === "POP" ? recall(key).y : undefined;
    let frame = 0;
    let restoring = false;

    const save = () => !restoring && remember(key, { y: Math.round(window.scrollY) });
    const stop = () => {
      restoring = false;
      cancelAnimationFrame(frame);
    };

    if (saved != null) {
      const started = performance.now();
      restoring = true;
      const attempt = () => {
        const ready = maxScroll() >= saved - 1;
        if (ready || performance.now() - started > GIVE_UP_AFTER) {
          jumpTo(saved);
          restoring = false;
        } else frame = requestAnimationFrame(attempt);
      };
      attempt();
    } else {
      if (!samePage && !hash) jumpTo(0);
      save();
    }

    window.addEventListener("scroll", save, { passive: true });
    /* The visitor takes over: never pull the page away from them. */
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      stop();
      window.removeEventListener("scroll", save);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [key]);
}
