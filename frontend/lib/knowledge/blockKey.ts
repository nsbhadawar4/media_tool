let blockSeq = 0;

/** A fresh editor key for a content block (unique within the page). Editor only: never sent to the server. */
export const newBlockKey = () => `blk-${++blockSeq}`;
