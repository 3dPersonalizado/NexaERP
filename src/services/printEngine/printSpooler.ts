import { useStore } from '../../store';
import { generateCanonicalPdfBlob } from '../pdfEngine/pdfGenerator';
import { resolveDocumentGeometry, resolveCanonicalDocumentConfig } from './documentSizes';
import { buildCanonicalHtml } from '../pdfEngine/canonicalHtmlBuilder';

let isProcessing = false;

/**
 * Initializes the background queue observer.
 * Listens to print jobs submitted to the Zustand store and processes them sequentially.
 */
export function initializePrintSpooler() {
  console.log('[PRINT-SPOOLER] Centered Background Print Spooler initialized.');

  // Subscribe to state change in store to catch added print jobs
  useStore.subscribe((state) => {
    const queue = state.printQueue || [];
    const hasAwaiting = queue.some((j) => j.status === 'aguardando');
    if (hasAwaiting && !isProcessing) {
      processNextJob();
    }
  });

  // Run immediate sweep in case some persist on boot
  processNextJob();
}

/**
 * Sequential consumer function. Guarantees a single print job is processed at any time.
 */
async function processNextJob() {
  if (isProcessing) return;

  const state = useStore.getState();
  const queue = state.printQueue || [];
  const nextJob = queue.find((j) => j.status === 'aguardando');

  if (!nextJob) return;

  isProcessing = true;
  console.log(`[PRINT-SPOOLER] Consuming job "${nextJob.id}" ("${nextJob.documentName}")...`);

  try {
    const { updatePrintJobStatus, updatePrintJobPdfUrl } = useStore.getState();

    // 1. Generate PDF Phase
    updatePrintJobStatus(nextJob.id, 'gerando_pdf');

    const subTabMap: Record<string, string> = {
      thermal_receipt: 'reciboTermico',
      order_ticket: 'cupomPedido',
      labels: 'etiqueta',
      bulk_labels: 'etiquetaLote',
      customer_experience: 'mensagemCliente',
      cracha: 'cracha'
    };
    const canonicalDocType = subTabMap[nextJob.documentId] || 'reciboTermico';

    // Resolve configured theme and watermark for this document
    const configMap: Record<string, any> = {
      thermal_receipt: state.receiptConfig,
      order_ticket: state.orderTicketConfig,
      labels: state.labelConfig,
      bulk_labels: state.labelBatchConfig,
      customer_experience: state.customerExperienceConfig,
      cracha: state.badgeConfig
    };
    const docConfig = configMap[nextJob.documentId];
    const theme = docConfig?.theme || 'classic';
    const themeId = docConfig?.themeId;

    const blob = await generateCanonicalPdfBlob(
      canonicalDocType,
      nextJob.payload || {},
      nextJob.paperErpId,
      {
        orientation: nextJob.orientation || 'portrait',
        marginMm: nextJob.marginMm ?? 0,
        scale: nextJob.scale ?? 1.0,
        safeMode: nextJob.safeMode || false,
        company: state.company,
        imageThemes: state.imageThemes || [],
        theme,
        themeId,
        driverPaperName: nextJob.driverPaperName
      }
    );

    const localPdfUrl = URL.createObjectURL(blob);
    updatePrintJobPdfUrl(nextJob.id, localPdfUrl);
    updatePrintJobStatus(nextJob.id, 'pronto_para_imprimir');
    updatePrintJobStatus(nextJob.id, 'imprimindo');

    // 2. Hardware Transmission Phase
    const isDesktopEnv = typeof window !== 'undefined' && ('electron' in window || !!(window as any).electron);

    if (isDesktopEnv) {
      const reader = new FileReader();
      reader.readAsDataURL(blob);

      await new Promise<void>((resolve, reject) => {
        reader.onloadend = async () => {
          try {
            const base64Data = reader.result as string;
            
            const geom = resolveDocumentGeometry(nextJob.documentId, null, {
              paperErpId: nextJob.paperErpId,
              orientation: nextJob.orientation,
              marginMm: nextJob.marginMm,
              scale: nextJob.scale,
              driverPaperName: nextJob.driverPaperName
            });

            // Generate direct standalone HTML to bypass PDF-viewer boundaries
            const resolvedConfig = resolveCanonicalDocumentConfig(canonicalDocType);
            const resolvedTheme = docConfig?.theme || resolvedConfig.theme || 'classic';
            const resolvedThemeId = docConfig?.themeId || resolvedConfig.themeId;
            const resolvedCustomFields = docConfig?.customFields || resolvedConfig.customFields;
            const watermarkTheme = resolvedConfig.watermarkTheme;

            const html = await buildCanonicalHtml({
              documentId: canonicalDocType,
              payload: nextJob.payload || {},
              paperSize: nextJob.paperErpId || 'A6',
              company: state.company,
              imageThemes: state.imageThemes || [],
              theme: resolvedTheme,
              themeId: resolvedThemeId,
              customFields: resolvedCustomFields,
              watermarkTheme,
              isExportPdf: true
            });

            if (
              (window as any).electron &&
              typeof (window as any).electron.printPdf === 'function'
            ) {
              const res = await (window as any).electron.printPdf({
                printerId: nextJob.printerId,
                printerName: nextJob.printerName,
                driverPaperName: nextJob.driverPaperName,
                orientation: nextJob.orientation,
                marginMm: nextJob.marginMm,
                scale: nextJob.scale,
                safeMode: nextJob.safeMode,
                pdfBase64: base64Data,
                html: html,
                paperWidthMm: geom.paperWidthMm,
                paperHeightMm: geom.paperHeightMm,
                jobId: nextJob.id,
                documentName: nextJob.documentName
              });

              if (res && res.success) {
                updatePrintJobStatus(nextJob.id, 'impresso');
                resolve();
              } else {
                reject(new Error(res?.error || 'Erro desconhecido na impressora física.'));
              }
            } else {
              reject(new Error('Hardware bridge de impressão nativa ausente ou corrompido no Desktop app.'));
            }
          } catch (e) {
            reject(e);
          }
        };
        reader.onerror = () => reject(new Error('Falha crítica ao ler estrutura binária de PDF.'));
      });
    } else {
      // WEB BROWSER FLOW: Gracefully fallback to PDF download to avoid blocking the user in Web Sandboxes
      const url = URL.createObjectURL(blob);
      const tempLink = document.createElement('a');
      tempLink.href = url;
      tempLink.download = `${nextJob.documentName.toLowerCase().replace(/\s+/g, '_')}.pdf`;
      document.body.appendChild(tempLink);
      tempLink.click();
      document.body.removeChild(tempLink);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      
      updatePrintJobStatus(nextJob.id, 'impresso');

      if (nextJob.printerId !== 'pdf-manual') {
        console.warn(
          `[PRINT-SPOOLER] Impressão direcionada para "${nextJob.printerName}" (${nextJob.paperErpId}) foi convertida em download PDF por limitações do ambiente Web Sandbox.`
        );
      }
    }

    console.log(`[PRINT-SPOOLER] Job "${nextJob.id}" spooled successfully.`);
  } catch (err: any) {
    console.error(`[PRINT-SPOOLER] Error processing queue job "${nextJob.id}":`, err);
    useStore.getState().updatePrintJobStatus(
      nextJob.id,
      'erro',
      err.message || 'Falha geral ao despachar impressão física.'
    );
  } finally {
    isProcessing = false;
    // Brief spacing gap to prevent high-priority CPU lock, then call recursively
    setTimeout(() => processNextJob(), 300);
  }
}
