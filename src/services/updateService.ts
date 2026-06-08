import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import packageJson from '../../package.json';

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  apkUrl?: string;
  publishDate?: string;
  releaseUrl?: string;
}

/**
 * Checks if the current platform is Android via Capacitor
 */
export const isAndroidNative = (): boolean => {
  return !!(Capacitor as any).isNative && Capacitor.getPlatform() === 'android';
};

/**
 * Helper to compare semantic versions (e.g., "1.2.0" vs "1.2.1")
 * Returns positive if v2 > v1, negative if v1 > v2, 0 if equal
 */
export const compareVersions = (v1: string, v2: string): number => {
  const parseVersion = (v: string): number[] => {
    const match = v.match(/\d+\.\d+(\.\d+)?/);
    if (!match) {
      const fallbackMatch = v.match(/\d+/);
      return fallbackMatch ? [Number(fallbackMatch[0])] : [0];
    }
    return match[0].split('.').map(Number);
  };

  const cleanV1 = parseVersion(v1);
  const cleanV2 = parseVersion(v2);

  for (let i = 0; i < Math.max(cleanV1.length, cleanV2.length); i++) {
    const num1 = cleanV1[i] || 0;
    const num2 = cleanV2[i] || 0;
    if (num2 !== num1) {
      return num2 - num1;
    }
  }
  return 0;
};

/**
 * Checks GitHub Releases for a newer version of the APK
 */
export const checkAndroidUpdate = async (
  owner?: string,
  repo?: string
): Promise<UpdateInfo> => {
  const currentVersion = packageJson.version;
  // Read dynamically from electron-builder publish configuration in package.json if available
  const publishConfig = (packageJson as any).build?.publish?.[0] || {};
  const queryOwner = owner || publishConfig.owner || 'Meusistema';
  const queryRepo = repo || publishConfig.repo || 'LukasfeERP';
  
  try {
    // Standard GitHub API to get the latest release
    const response = await fetch(`https://api.github.com/repos/${queryOwner}/${queryRepo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github.v3+json',
      },
    });

    if (!response.ok) {
      throw new Error(`O servidor do GitHub retornou status ${response.status}. Verifique se o repositório é público ou se atingiu o limite de consultas.`);
    }

    const data = await response.json();
    const latestVersion = data.tag_name || '';
    const releaseNotes = data.body || '';
    const publishDate = data.published_at || '';
    const releaseUrl = data.html_url || `https://github.com/${queryOwner}/${queryRepo}/releases/latest`;

    // Find the first APK asset in the release assets
    const apkAsset = data.assets?.find((asset: any) => asset.name && asset.name.endsWith('.apk'));
    const apkUrl = apkAsset ? apkAsset.browser_download_url : undefined;

    const available = compareVersions(currentVersion, latestVersion) > 0;

    return {
      available,
      currentVersion,
      latestVersion,
      releaseNotes,
      apkUrl,
      publishDate,
      releaseUrl,
    };
  } catch (error: any) {
    console.error('[UpdateService] Erro ao verificar atualizações no GitHub:', error);
    // Custom friendly message detailing standard repository path
    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseNotes: `Para testar atualizações manuais no celular, você pode utilizar o menu de Opções Avançadas informando uma URL direta para um aplicativo APK de testes. Erro de API: ${error?.message || 'Sem conexão'}`,
      releaseUrl: `https://github.com/${queryOwner}/${queryRepo}/releases`
    };
  }
};

/**
 * Helper to convert Blob to Base64 String
 */
const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const result = reader.result as string;
      // Extract the raw base64 data from Data URL
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
};

/**
 * Downloads a new APK file and saves it in the local cache, 
 * then opens it with FileOpener to initiate update installation.
 */
export const downloadAndInstallApk = async (
  apkUrl: string,
  onProgress: (progress: number) => void
): Promise<{ success: boolean; error?: string }> => {
  if (!isAndroidNative()) {
    return { success: false, error: 'Apenas dispositivos Android nativos podem instalar APKs.' };
  }

  const filename = 'update_v_' + Date.now() + '.apk';

  try {
    onProgress(5); // Started download

    // 1. Double check permission or write support (request permissions if needed)
    // Filesystem handles permission requesting automatically or fails with clear message.

    // 2. We'll try using standard window fetch first (supports large files nicely)
    // alternative: write it directly into Directory.Cache
    onProgress(10);
    const response = await fetch(apkUrl);
    if (!response.ok) {
      throw new Error(`Erro ao baixar APK: Código HTTP ${response.status}`);
    }

    // We can track fetch progress if Content-Length is provided
    const contentLength = response.headers.get('content-length');
    let totalBytes = contentLength ? parseInt(contentLength, 10) : 0;
    
    let receivedBytes = 0;
    let base64Data = '';

    if (response.body && totalBytes > 0) {
      onProgress(15);
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        chunks.push(value);
        receivedBytes += value.length;
        
        if (totalBytes > 0) {
          const currentPercent = 15 + Math.floor((receivedBytes / totalBytes) * 70); // scale between 15% and 85%
          onProgress(currentPercent);
        }
      }

      // Concatenate the chunks
      const combined = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.length;
      }

      // Convert combined to base64 safely
      onProgress(88);
      
      // Converting to blob first to use highly robust FileReader encoding
      const blob = new Blob([combined], { type: 'application/vnd.android.package-archive' });
      base64Data = await blobToBase64(blob);
    } else {
      // Fallback if ReadableStream reader is not available
      onProgress(30);
      const blob = await response.blob();
      onProgress(75);
      base64Data = await blobToBase64(blob);
    }

    onProgress(90); // File downloaded, writing to local storage

    // 3. Save file using Capacitor Filesystem
    const writeResult = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });

    onProgress(95);

    // 4. Get the native URL/URI of the saved file
    const fileUri = writeResult.uri;
    console.log('[UpdateService] APK salvo com sucesso em:', fileUri);

    // 5. Open file using @capacitor-community/file-opener
    onProgress(98);
    await FileOpener.open({
      filePath: fileUri,
      contentType: 'application/vnd.android.package-archive',
    });

    onProgress(100);
    return { success: true };
  } catch (error: any) {
    console.error('[UpdateService] Falha ao baixar ou instalar APK:', error);
    return { 
      success: false, 
      error: error?.message || 'Erro inesperado durante a atualização.' 
    };
  }
};
