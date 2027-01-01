/**
 * Whether a window lies over the board: the one question "is what is behind it hers to use".
 * The marker is the one every such window carries (`aria-modal="true"`); the panel's board tab
 * says `"false"`, for it lies beside the board and not over it.
 */

type Asked = Pick<ParentNode, "querySelector">;

export function modalOpen(root: Asked | null | undefined): boolean {
  return root?.querySelector('[aria-modal="true"]') != null;
}

/** Tells `tell` when a window opens over `root` and when the last of them is shut. */
export function watchModal(root: HTMLElement, tell: (open: boolean) => void): () => void {
  let was = false;
  const look = (): void => {
    const is = modalOpen(root);
    if (is === was) return;
    was = is;
    tell(is);
  };
  const observer = new MutationObserver(look);
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-modal"],
  });
  look();
  return () => observer.disconnect();
}
