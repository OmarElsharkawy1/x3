import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { isInstalled, isIOS } from "../../lib/device";
import { canShareFile, downloadFile, shareFile } from "../../lib/imageFile";
import { useSaid } from "../../lib/useSaid";
import Icon from "../Icon";

/**
 * A night's image, over the whole screen: to look at, and from there to share or download. The names are small when the
 * picture fits a phone, so a tap (or the button) makes it big enough to read. Android's Back and Escape close it.
 */
export default function ImageViewer({ file, title, night, onClose }: { file: File; title: string; night: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string>();
  const [big, setBig] = useState(false);
  const at = useRef({ x: 0.5, y: 0, left: 0, top: 0 }); // the spot tapped: how far along the picture, and where on the box
  const [said, say] = useSaid();

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    const d = dialog.current!;
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); } // iPhones before iOS 15.4 have no showModal
  }, []);
  // The spot that was tapped stays under the finger.
  useLayoutEffect(() => {
    const b = box.current!, { x, y, left, top } = at.current;
    b.scrollTo(x * b.scrollWidth - left, y * b.scrollHeight - top);
  }, [big]);

  const zoom = (e?: MouseEvent<HTMLImageElement>) => {
    const b = box.current!.getBoundingClientRect();
    if (e) {
      const r = e.currentTarget.getBoundingClientRect();
      at.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, left: e.clientX - b.left, top: e.clientY - b.top };
    } else at.current = { x: 0, y: 0, left: 0, top: 0 };
    setBig(!big);
  };

  const shareable = canShareFile(file);
  // In an app on the iPhone's Home Screen a download does nothing, or leaves you on a page with no way back. Its share sheet saves pictures.
  const download = !(shareable && isIOS() && isInstalled());
  const failed = "Couldn't open sharing. Try again.";

  return (
    <dialog ref={dialog} className="viewer" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="viewer-in">
        <div className="viewer-top">
          <b>{title}</b>
          <button type="button" className="iconbtn" aria-label={big ? "Zoom out" : "Zoom in"} onClick={() => zoom()}><Icon name={big ? "zoomout" : "zoomin"} size={24} /></button>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="close" size={24} /></button>
        </div>
        <div className={big ? "viewer-pic big" : "viewer-pic"} ref={box} tabIndex={0} role="group" aria-label="The picture">
          {url && <img src={url} alt={`${title} of ${night}`} onClick={zoom} />}
        </div>
        <div className="viewer-foot">
          {shareable && isIOS() && <p>To save it to Photos, tap Share, then Save Image.</p>}
          {said === failed && <p>{said}</p>}
          <div className="row">
            {shareable && <button type="button" className="btn primary" onClick={async () => { if (await shareFile(file) === "failed") say(failed); }}><Icon name="share" />Share</button>}
            {download && <button type="button" className={shareable ? "btn" : "btn primary"} onClick={() => { downloadFile(file); say("Downloaded"); }}>
              <Icon name={said === "Downloaded" ? "check" : "download"} />{said === "Downloaded" ? said : "Download"}
            </button>}
          </div>
          <span role="status" className="sr">{said}</span>
        </div>
      </div>
    </dialog>
  );
}
