import { useStore } from '../store';

export type CredentialContext = 
  | 'LOGIN' 
  | 'MASTER_AUTH' 
  | 'OPERACAO' 
  | 'PONTO' 
  | 'TERMINAL' 
  | 'TROCA_OPERADOR' 
  | 'ADM_ACCESS';

export interface ValidationResult {
  success: boolean;
  error?: string;
  user?: any;
  tag?: any;
}

class CredentialValidationService {
  // Anti-loop and Cooldown memory
  private lastValue: string = '';
  private lastTime: number = 0;
  private lastType: 'NFC' | 'QR' | null = null;
  
  // Rate-limiting and flood protection
  private recentAttempts: { timestamp: number; value: string }[] = [];
  private invalidAttemptsCount = 0;
  private lockoutUntil = 0;
  private isProcessing = false;

  private normalizeUID(val: string): string {
    return (val || '').trim().replace(/[:\s-]/g, '').toUpperCase();
  }

  /**
   * Resets the flood/rate limits and error tracking counters.
   */
  public resetSecurityCounters() {
    this.invalidAttemptsCount = 0;
    this.lockoutUntil = 0;
    this.recentAttempts = [];
    this.isProcessing = false;
    console.log('[Security Hardening] Security counters reset.');
  }

  /**
   * Hardened validation interface for all entry mechanisms, 
   * enforcing anti-flood, de-conflict, and contextual rule enforcement.
   */
  public validateCredential(
    rawCredentialValue: string,
    type: 'NFC' | 'QR',
    context: CredentialContext,
    options?: {
      targetTerminalId?: string;
      requiredRole?: string;
    }
  ): ValidationResult {
    const now = Date.now();
    const cleanVal = this.normalizeUID(rawCredentialValue);

    // 1. Lockout Validation (Anti-Brute-Force & Cooldown penalty)
    if (now < this.lockoutUntil) {
      const remainingSecs = Math.ceil((this.lockoutUntil - now) / 1000);
      return {
        success: false,
        error: `Múltiplas tentativas incorretas. Sistema bloqueado temporariamente por ${remainingSecs}s.`
      };
    }

    // 2. Concurrency Lockout (Prevent race-conditions or QR + NFC overlapping reads)
    if (this.isProcessing) {
      return {
        success: false,
        error: 'Outra operação de validação de credencial está em andamento.'
      };
    }

    this.isProcessing = true;

    try {
      // 3. Simultaneous Input Conflict Check (QR & NFC overlapping in < 1 second)
      if (this.lastTime > 0 && Math.abs(now - this.lastTime) < 1000) {
        if (this.lastType !== type) {
          this.logSecurityAudit(
            'Conflito de Leitura',
            `Leitura simultânea detectada (NFC + QR). Negado para evitar sobreposição estrutural de login.`,
            'alerta'
          );
          return {
            success: false,
            error: 'Erro de conflito: QR Code e NFC detectados simultaneamente. Aproxime apenas um por vez.'
          };
        }
      }

      // 4. Anti-loop & Debouncer Global (Cooldon temporal de leitura individual por tag/token)
      if (cleanVal === this.lastValue && (now - this.lastTime < 2000)) {
        console.warn(`[Security Hardening] Anti-loop ativado para UID/Token: ${cleanVal}`);
        return {
          success: false,
          error: 'Operação redundante recente. Por favor, aguarde 2 segundos para ler novamente.'
        };
      }

      // 5. Flood Protection / Volumetric rate limiting
      this.recentAttempts = this.recentAttempts.filter(att => now - att.timestamp < 10000); // look at past 10s
      this.recentAttempts.push({ timestamp: now, value: cleanVal });

      if (this.recentAttempts.length > 5) {
        this.lockoutUntil = now + 15000; // 15 second lockout penalty
        this.logSecurityAudit(
          'Flood Múltiplo',
          `Rate limit excedido: 5 tentativas em menos de 10 segundos. Lockout ativado por 15 segundos.`,
          'bloqueado'
        );
        return {
          success: false,
          error: 'Excessivas tentativas de leitura rápidas. Sistema travado por 15 segundos por segurança.'
        };
      }

      // Store state for tracking
      this.lastValue = cleanVal;
      this.lastTime = now;
      this.lastType = type;

      // Access Zustand store dynamically
      const storeState = useStore.getState();
      const users = storeState.users || [];
      const tags = storeState.nfcTags || [];

      // ------------------------------------
      // CASE A: NFC Credential Flow
      // ------------------------------------
      if (type === 'NFC') {
        const tag = tags.find(t => this.normalizeUID(t.uid) === cleanVal && t.status !== 'Excluido');

        if (!tag) {
          this.registerInvalidAttempt(`Tentativa NFC inválida com tag inexplicada (UID: ${rawCredentialValue})`);
          return { success: false, error: 'Tag NFC não cadastrada no sistema.' };
        }

        // Status rule validation
        if (tag.status === 'Bloqueado') {
          this.registerInvalidAttempt(`Tentativa NFC de acesso com tag bloqueada (UID: ${tag.uid})`);
          return { success: false, error: 'Esta credencial está marcada como BLOQUEADA no sistema.' };
        }
        if (tag.status === 'Perdido') {
          this.registerInvalidAttempt(`Tentativa NFC de acesso com tag perdida (UID: ${tag.uid})`);
          return { success: false, error: 'Esta credencial está desabilitada por ter sido marcada como PERDIDA.' };
        }
        if (tag.status === 'Quarentena') {
          this.registerInvalidAttempt(`Tentativa NFC em quarentena detectada (UID: ${tag.uid})`);
          return { success: false, error: 'Esta credencial está retida em período de quarentena de segurança.' };
        }
        if (tag.dataExpiracao && now > tag.dataExpiracao) {
          this.registerInvalidAttempt(`Tentativa NFC com tag expirada (UID: ${tag.uid})`);
          return { success: false, error: 'Esta credencial NFC expirou e precisa ser revalidada.' };
        }

        // Verification of link to user
        if (!tag.usuarioVinculado) {
          this.registerInvalidAttempt(`Tentativa NFC com tag livre sem operador (UID: ${tag.uid})`);
          return { success: false, error: 'Esta tag NFC de aproximação não possui operador vinculado.' };
        }

        const user = users.find(u => u.id === tag.usuarioVinculado);
        if (!user) {
          this.registerInvalidAttempt(`Tentativa NFC com tag vinculada a usuário inexistente (UID: ${tag.uid})`);
          return { success: false, error: 'Colaborador portador da credencial não está ativo no ERP.' };
        }

        if (user.status !== 'ativo') {
          this.registerInvalidAttempt(`Tentativa NFC com colaborador inativo: ${user.fullName} (${user.login})`);
          return { success: false, error: 'O cadastro do colaborador portador desta tag está inativo.' };
        }

        // Context checks
        const contextError = this.validateContextRules(user, tag, context, options);
        if (contextError) {
          this.registerInvalidAttempt(`Incompatibilidade de contexto NFC [${context}]: ${contextError}`);
          return { success: false, error: contextError };
        }

        // Reset invalid counts on successful validation
        this.invalidAttemptsCount = 0;
        return { success: true, user, tag };
      }

      // ------------------------------------
      // CASE B: QR Code Credential Flow (Badge QR or standard string)
      // ------------------------------------
      else {
        // Find badge by token or find old qrCodeToken standard
        let matchedUser = users.find(u => u.qrCodeToken === rawCredentialValue && u.status === 'ativo');

        // Fallback or complex payload parse
        if (!matchedUser) {
          try {
            // Check if QR matches structured JSON payload
            const parsed = JSON.parse(rawCredentialValue);
            if (parsed && typeof parsed === 'object') {
              const uId = parsed.userId || parsed.id;
              const tokId = parsed.tokenId || parsed.token;
              matchedUser = users.find(u => u.id === uId && u.qrCodeToken === tokId && u.status === 'ativo');
            }
          } catch {
            // Safe ignore of JSON parse errors if standard token string
          }
        }

        // Try badges if there are badges in the architecture (using old user tags as fallback)
        if (!matchedUser) {
          this.registerInvalidAttempt(`Tentativa QR Code inválida. Token ou payload desconhecido.`);
          return { success: false, error: 'Crachá QR Code não identificado ou inativo.' };
        }

        if (matchedUser.status !== 'ativo') {
          this.registerInvalidAttempt(`Tentativa QR Code com colaborador inativo: ${matchedUser.fullName}`);
          return { success: false, error: 'O cadastro do colaborador associado ao QR Code está inativo.' };
        }

        // Context checks
        const contextError = this.validateContextRules(matchedUser, null, context, options);
        if (contextError) {
          this.registerInvalidAttempt(`Incompatibilidade de contexto QR [${context}]: ${contextError}`);
          return { success: false, error: contextError };
        }

        // Reset invalid counts on success
        this.invalidAttemptsCount = 0;
        return { success: true, user: matchedUser };
      }

    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Specific rules relative to the current task or action context.
   */
  private validateContextRules(
    user: any,
    tag: any | null,
    context: CredentialContext,
    options?: { targetTerminalId?: string; requiredRole?: string }
  ): string | null {
    const storeState = useStore.getState();

    // Context A: LOGIN OPERACIONAL
    if (context === 'LOGIN') {
      // Prevent Master level tags from standard oper login
      if (tag && tag.tipoCredencial === 'MASTER') {
        return 'Esta credencial master requer validação de autorização dedicada, não de terminal geral.';
      }
    }

    // Context B: MASTER AUTHORIZATION (Permissions override)
    if (context === 'MASTER_AUTH') {
      const isMasterRole = user.roleId === 'master' || user.isMasterAdmin || user.roleId === 'supervisor' || (tag && tag.tipoCredencial === 'MASTER');
      const isAdmRole = user.roleId === 'admin' || user.login === '588398' || (tag && tag.tipoCredencial === 'ADM');
      
      if (!isMasterRole && !isAdmRole) {
        return 'Chave Rejeitada: Nível de permissão insuficiente (Supervisor ou Master exigido).';
      }
    }

    // Context C: ADM ACCESS (Security & Central Panels)
    if (context === 'ADM_ACCESS') {
      const isAdm = user.roleId === 'admin' || user.isOwner || user.isMasterAdmin || user.login === '588398' || (tag && tag.tipoCredencial === 'ADM');
      if (!isAdm) {
        return 'Acesso Administrativo Rejeitado: Esta seção é exclusiva para Administradores do Sistema.';
      }
    }

    // Context D: TERMINAL VINCULADO
    if (context === 'TERMINAL' && options?.targetTerminalId) {
      // Let store do its terminal validation checks
      const terminalCheck = storeState.validateTerminalAccess(options.targetTerminalId, user.id);
      if (!terminalCheck.success) {
        return terminalCheck.error || 'Acesso negado para este colaborador neste terminal.';
      }
    }

    // Context E: CHECK ROLE
    if (options?.requiredRole) {
      if (user.roleId !== options.requiredRole) {
        return `Acesso negado: Requer nível hierárquico correspondente a ${options.requiredRole}.`;
      }
    }

    return null;
  }

  /**
   * Registry/Accounting of successive bad reads for security throttling.
   */
  private registerInvalidAttempt(errorMessage: string) {
    this.invalidAttemptsCount++;
    console.warn(`[Security Hardening] Tentativa falha contabilizada (#${this.invalidAttemptsCount}): ${errorMessage}`);
    
    // Log in database/active store
    this.logSecurityAudit('Leitura Rejeitada', errorMessage, 'erro');

    if (this.invalidAttemptsCount >= 3) {
      const lockDuration = 1000 * (this.invalidAttemptsCount === 3 ? 10 : 30); // 10s or 30s lockout
      this.lockoutUntil = Date.now() + lockDuration;
      this.logSecurityAudit(
        'Lockout por Intrusão',
        `Acesso temporariamente bloqueado por exceder 3 tentativas seguidas sem sucesso.`,
        'bloqueado'
      );
    }
  }

  /**
   * Central Audit log bridge.
   */
  private logSecurityAudit(actionSubject: string, desc: string, stateStatus: 'sucesso' | 'erro' | 'alerta' | 'bloqueado') {
    try {
      const storeState = useStore.getState();
      storeState.logAction({
        module: 'Segurança NFC/QR',
        actionType: 'login',
        action: actionSubject,
        description: desc,
        status: stateStatus === 'bloqueado' ? 'erro' : stateStatus === 'alerta' ? 'bloqueado' : stateStatus
      });
      storeState.addActivity(`Policiamento de Credenciais: ${desc}`, 'alert', 'Crachá');
    } catch (e) {
      console.error('[Security Hardening audit failure]: ', e);
    }
  }
}

export const credentialValidationService = new CredentialValidationService();
