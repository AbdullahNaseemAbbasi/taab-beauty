import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { recall, remember } from "../lib/scrollMemory.js";

export const BATCH_SIZE = 12;

/*
 * Shows a long list a batch at a time. The catalogue is already in memory, so a batch only adds cards
 * (their photos load lazily) and makes no request. `listKey` names the list: when it changes (another
 * category, filter or sort) the list starts again; on Back it reopens at the length it had.
 */
export default function useBatches(items, listKey, size = BATCH_SIZE) {
  const { key } = useLocation();
  const type = useNavigationType();
  const start = () => ({ listKey, count: Math.max(size, (type === "POP" && recall(key).n) || 0) });
  const [state, setState] = useState(start);
  let current = state;
  if (state.listKey !== listKey) {
    current = start();
    setState(current);
  }
  const { count } = current;

  useEffect(() => {
    remember(key, { n: count });
  }, [key, count]);

  const showMore = useCallback(() => setState((value) => ({ ...value, count: value.count + size })), [size]);
  return { visible: items.slice(0, count), hasMore: count < items.length, showMore };
}
