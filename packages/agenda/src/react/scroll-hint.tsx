"use client";

import { useEffect, useState, type RefObject } from "react";
import { useLanguage } from "./language";

/** Whether a scroller has more below what is on screen. */
export function useMoreBelow(scroller: RefObject<HTMLElement | null>, ready = true) {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const element = scroller.current;
    if (!ready || !element) return;
    const update = () =>
      setMore(element.scrollHeight - element.clientHeight - element.scrollTop > 24);
    update();
    element.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(element);
    const content = new MutationObserver(update);
    content.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener("scroll", update);
      resize.disconnect();
      content.disconnect();
    };
  }, [scroller, ready]);
  return more;
}

/**
 * Says the terminal goes on below, while it does. It sits on the bottom edge of
 * the scroller without taking any room, and a tap scrolls down.
 */
export function ScrollHint({
  scroller,
  more,
}: {
  scroller: RefObject<HTMLElement | null>;
  more: boolean;
}) {
  const language = useLanguage();
  if (!more) return null;
  return (
    <div className="scrollhint" aria-hidden="true">
      <button
        type="button"
        tabIndex={-1}
        onClick={() => {
          const element = scroller.current;
          element?.scrollBy({ top: element.clientHeight * 0.8, behavior: "smooth" });
        }}
      >
        {language === "pt" ? "↓ rolar" : "↓ scroll"}
      </button>
    </div>
  );
}
