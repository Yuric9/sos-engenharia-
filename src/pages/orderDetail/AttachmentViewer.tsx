import { ChevronLeft, ChevronRight, FileText, X } from 'lucide-react';
import { fileKind, fileSize, ViewerState } from './attachmentFiles';

/** Janela que mostra imagem ou PDF do anexo, com navegação entre as imagens. */
export default function AttachmentViewer({
  viewer,
  imageCount,
  onClose,
  onNavigate,
}: {
  viewer: NonNullable<ViewerState>;
  imageCount: number;
  onClose: () => void;
  onNavigate: (step: number) => void;
}) {
  return (
    <div className="attachment-viewer" role="dialog" aria-modal="true" onClick={() => onClose()}>
      <div className="attachment-viewer-card" onClick={(e) => e.stopPropagation()}>
        <div className="attachment-viewer-head">
          <div>
            <strong>{viewer.attachment.name}</strong>
            <span>
              {fileKind(viewer.attachment)} • {fileSize(viewer.attachment)}
              {viewer.imageIndex !== undefined
                ? ` • ${viewer.imageIndex + 1} de ${imageCount}`
                : ''}
            </span>
          </div>
          <button className="icon-btn" type="button" title="Fechar" onClick={() => onClose()}>
            <X size={20} />
          </button>
        </div>
        <div className="attachment-viewer-body">
          {viewer.attachment.type.startsWith('image/') ? (
            <>
              <img src={viewer.url} alt={viewer.attachment.name} />
              {imageCount > 1 && (
                <>
                  <button
                    className="viewer-nav viewer-prev"
                    type="button"
                    onClick={() => onNavigate(-1)}
                  >
                    <ChevronLeft size={28} />
                  </button>
                  <button
                    className="viewer-nav viewer-next"
                    type="button"
                    onClick={() => onNavigate(1)}
                  >
                    <ChevronRight size={28} />
                  </button>
                </>
              )}
            </>
          ) : viewer.attachment.type === 'application/pdf' ? (
            <iframe src={viewer.url} title={viewer.attachment.name} />
          ) : (
            <div className="unsupported-preview">
              <FileText size={54} />
              <strong>{viewer.attachment.name}</strong>
              <p>
                Este tipo de arquivo não possui pré-visualização interna. O arquivo continua
                armazenado normalmente na O.S.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
