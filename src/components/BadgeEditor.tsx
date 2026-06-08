import React from "react";
import {
  Printer,
  Download,
  ImageIcon,
  Layout,
  Settings2,
  RefreshCw,
  QrCode as QrCodeIcon,
  Scissors,
  Palette,
  User,
  Eye,
  Trash2,
  Sliders,
  CheckCircle2,
  Search,
  ChevronDown,
} from "lucide-react";
import { useStore } from "../store";
import { cn } from "../lib/utils";
import Badge from "./Badge";
import { getPaperConfig, getPaperSpecsDisplay } from "../lib/paperSizes";
import { generateCanonicalPdfBlob, downloadOrSharePdf } from "../services/pdfEngine/pdfGenerator";

export default function BadgeEditor() {
  const badgeConfig = useStore((state) => state.badgeConfig);
  const updateBadgeConfig = useStore((state) => state.updateBadgeConfig);
  const logAction = useStore((state) => state.logAction);
  const currentUser = useStore((state) => state.currentUser);
  const badgeSelectedUserId = useStore((state) => state.badgeSelectedUserId);
  const setBadgeSelectedUserId = useStore((state) => state.setBadgeSelectedUserId);

  // Selected collaborator selector
  const users = useStore((state) => state.users) || [];
  const userRoles = useStore((state) => state.userRoles) || [];

  const [selectedUserId, setSelectedUserId] = React.useState<string>(() => {
    return currentUser?.id || "colab-sample-999";
  });

  React.useEffect(() => {
    if (badgeSelectedUserId) {
      setSelectedUserId(badgeSelectedUserId);
      setBadgeSelectedUserId(null); // release
    }
  }, [badgeSelectedUserId, setBadgeSelectedUserId]);

  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [isDropdownOpen, setIsDropdownOpen] = React.useState<boolean>(false);

  const filteredUsers = React.useMemo(() => {
    if (!searchQuery) return users;
    const query = searchQuery.toLowerCase();
    return users.filter(
      (u) =>
          (u.fullName || "").toLowerCase().includes(query) ||
          (u.matricula || "").toLowerCase().includes(query) ||
          (u.login || "").toLowerCase().includes(query)
    );
  }, [users, searchQuery]);

  const currentUserObj = React.useMemo(() => {
    const found = users.find((u) => u.id === selectedUserId);
    if (found) return found;
    return {
      id: "colab-sample-999",
      fullName: "JOÃO DE SOUZA SILVA",
      login: "joao.silva",
      matricula: "588398",
      isAdmin: true,
      status: "ativo" as const,
      qrCodeToken: "588398",
      image:
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=256&auto=format&fit=crop",
      roleId: "admin",
      primaryFunction: "COORDENADOR DE EXPEDIÇÃO",
      loja: "FILIAL SÃO PAULO",
      setor: "EXPEDIÇÃO",
    };
  }, [users, selectedUserId]);

  const userRole = React.useMemo(() => {
    if (currentUserObj.id === "colab-sample-999") {
      return "COORDENADOR DE EXPEDIÇÃO";
    }
    
    // Check if user is an Administrator / System Owner / Master Admin
    if (
      currentUserObj.id === "admin" ||
      currentUserObj.isAdmin ||
      currentUserObj.isMasterAdmin ||
      currentUserObj.isOwner ||
      currentUserObj.roleId === "administrador" ||
      currentUserObj.login?.toLowerCase() === "adm"
    ) {
      return "ADMINISTRADOR";
    }

    // Lookup custom role name from user roles
    const roleObj = userRoles.find((r) => r.id === currentUserObj.roleId);
    if (roleObj) {
      return roleObj.name.toUpperCase();
    }

    // Substring checking fallback for supervisor
    if (
      currentUserObj.roleId?.toLowerCase().includes("supervisor") ||
      currentUserObj.primaryFunction?.toLowerCase().includes("supervisor")
    ) {
      return "SUPERVISOR";
    }

    // Substring checking fallback for manager
    if (currentUserObj.roleId?.toLowerCase().includes("gerente")) {
      return "GERENTE";
    }

    return "OPERADOR";
  }, [userRoles, currentUserObj]);

  const company = useStore((state) => state.company);
  const [isGenerating, setIsGenerating] = React.useState(false);

  const handleGenerateBadgePDF = async () => {
    if (currentUserObj.id === "colab-sample-999") {
      alert("Ação Bloqueada: Não é permitido gerar PDF ou exportar crachá para o Colaborador de Modelo (PRÉ-VISUALIZAÇÃO). Selecione um colaborador real.");
      return;
    }
    try {
      setIsGenerating(true);
      const isHorizontal = badgeConfig.badgeWidth > badgeConfig.badgeHeight;
      const blob = await generateCanonicalPdfBlob(
        'cracha',
        {
          user: currentUserObj,
          role: userRole,
          config: badgeConfig,
          viewType: 'ambos'
        },
        'A6',
        {
          orientation: isHorizontal ? 'portrait' : 'landscape',
          marginMm: 0,
          scale: 1,
          safeMode: true,
          company,
          isExportPdf: true
        }
      );
      await downloadOrSharePdf(blob, `cracha_${currentUserObj.login || currentUserObj.matricula || 'colaborador'}`);
    } catch (err: any) {
      console.error(err);
      alert(`Falha ao gerar PDF: ${err.message || err}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePhysicalPrintBadge = async () => {
    if (currentUserObj.id === "colab-sample-999") {
      alert("Ação Bloqueada: Não é permitido imprimir crachá para o Colaborador de Modelo (PRÉ-VISUALIZAÇÃO). Selecione um colaborador real.");
      return;
    }
    try {
      const activePaperSize = 'A6';
      const isHorizontal = badgeConfig.badgeWidth > badgeConfig.badgeHeight;
      const compiled = {
        user: currentUserObj,
        role: userRole,
        config: badgeConfig,
        viewType: 'ambos' as const
      };

      const bindings = useStore.getState().documentPrintConfigs || [];
      const activePrintConfig = bindings.find(c => (c.documentId as string) === 'cracha');

      if (!activePrintConfig || activePrintConfig.printerId === 'pdf-manual') {
        await handleGenerateBadgePDF();
        return;
      }

      const printersList = useStore.getState().printers || [];
      const targetPrinter = printersList.find(p => p.id === activePrintConfig.printerId);
      if (!targetPrinter) {
        alert('A impressora vinculada a Crachás não foi encontrada.');
        return;
      }

      const allMappings = useStore.getState().paperDriverMappings || [];
      const matchedMapping = allMappings.find(
        m => m.printerId === targetPrinter.id && m.paperErpId === activePaperSize
      );

      let finalDriverPaperName = activePrintConfig.driverPaperName || 'A6';
      let finalOrientation: 'portrait' | 'landscape' = isHorizontal ? 'landscape' : 'portrait';
      let finalMarginMm = activePrintConfig.marginMm || 0;
      let finalScale = activePrintConfig.scale || 1.0;
      let finalSafeMode = activePrintConfig.safeModeActive || false;

      if (matchedMapping) {
        finalDriverPaperName = matchedMapping.driverPaperName;
        finalOrientation = matchedMapping.orientation;
        finalMarginMm = matchedMapping.marginMm;
        finalScale = matchedMapping.scale;
        finalSafeMode = matchedMapping.safeMode;
      }

      // Force portrait or landscape orientation on A6 so both front and back fit on a single sheet, matching PDF generation
      if (activePaperSize === 'A6') {
        finalOrientation = isHorizontal ? 'portrait' : 'landscape';
      }

      const { addPrintJob } = useStore.getState();
      addPrintJob({
        documentId: 'cracha' as any,
        documentName: `Crachá de Acesso - ${currentUserObj.fullName}`,
        printerId: targetPrinter.id,
        printerName: targetPrinter.name,
        paperErpId: activePaperSize,
        driverPaperName: finalDriverPaperName,
        orientation: finalOrientation,
        marginMm: finalMarginMm,
        scale: finalScale,
        safeMode: finalSafeMode,
        payload: compiled
      });

      alert('Incluído com sucesso na fila de impressão do crachá do ERP!');
    } catch (err: any) {
      console.error(err);
      alert(`Falha ao imprimir crachá: ${err.message}`);
    }
  };

  const userName = currentUserObj.fullName;

  const paperConfig = React.useMemo(
    () =>
      getPaperConfig(
        badgeConfig.paperSize,
        badgeConfig.orientation,
        badgeConfig.customWidth,
        badgeConfig.customHeight,
      ),
    [
      badgeConfig.paperSize,
      badgeConfig.orientation,
      badgeConfig.customWidth,
      badgeConfig.customHeight,
    ],
  );

  const specs = React.useMemo(
    () => getPaperSpecsDisplay(paperConfig),
    [paperConfig],
  );

  const ColorPicker = ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value?: string;
    onChange: (val: string) => void;
  }) => (
    <div className="space-y-1">
      <label className="text-[7px] font-black text-white/30 uppercase tracking-widest px-1">
        {label}
      </label>
      <div className="flex gap-1.5 bg-white/5 border border-white/5 rounded-lg p-1.5">
        <div
          className="w-5 h-5 rounded-md border border-white/10 shrink-0 cursor-pointer p-0.5"
          style={{ backgroundColor: value }}
        >
          <input
            type="color"
            value={value || "#000000"}
            onChange={(e) => onChange(e.target.value)}
            className="w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        <input
          type="text"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 bg-black/40 border border-white/10 rounded-md px-1.5 py-0.5 text-[8px] text-white font-mono uppercase"
          placeholder="#000"
        />
      </div>
    </div>
  );

  const COLOR_PRESETS = [
    {
      name: "Industrial",
      primary: "#059669",
      secondary: "#064e3b",
      accent: "#10b981",
      text: "#ffffff",
      back: "#064e3b",
    },
    {
      name: "Safe Blue",
      primary: "#2563eb",
      secondary: "#1e3a8a",
      accent: "#60a5fa",
      text: "#ffffff",
      back: "#1e3a8a",
    },
    {
      name: "Danger",
      primary: "#ef4444",
      secondary: "#7f1d1d",
      accent: "#fecaca",
      text: "#ffffff",
      back: "#7f1d1d",
    },
    {
      name: "Deep Night",
      primary: "#111827",
      secondary: "#000000",
      accent: "#fbbf24",
      text: "#ffffff",
      back: "#000000",
    },
    {
      name: "Minimalist",
      primary: "#f8fafc",
      secondary: "#ffffff",
      accent: "#0f172a",
      text: "#000000",
      back: "#ffffff",
    },
    {
      name: "Amber Gold",
      primary: "#d97706",
      secondary: "#451a03",
      accent: "#fbbf24",
      text: "#ffffff",
      back: "#451a03",
    },
    {
      name: "Royal Purple",
      primary: "#7c3aed",
      secondary: "#2e1065",
      accent: "#a78bfa",
      text: "#ffffff",
      back: "#2e1065",
    },
    {
      name: "Burgundy Vinho",
      primary: "#991b1b",
      secondary: "#450a0a",
      accent: "#fca5a5",
      text: "#ffffff",
      back: "#450a0a",
    },
    {
      name: "Modern Teal",
      primary: "#0d9488",
      secondary: "#115e59",
      accent: "#2dd4bf",
      text: "#ffffff",
      back: "#115e59",
    },
    {
      name: "Classic Charcoal",
      primary: "#374151",
      secondary: "#111827",
      accent: "#f59e0b",
      text: "#ffffff",
      back: "#111827",
    },
    {
      name: "High-Vis Security",
      primary: "#ea580c",
      secondary: "#431407",
      accent: "#fdba74",
      text: "#ffffff",
      back: "#431407",
    },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-4 p-1 grow overflow-y-auto lg:overflow-hidden animate-in fade-in duration-500 h-auto lg:h-[calc(100vh-120px)]">
      {/* Configuration Section - Refactored to 2 columns with elegant compact cards */}
      <div className="w-full lg:w-[650px] flex flex-col md:flex-row gap-3 lg:overflow-y-auto custom-scrollbar pr-1 shrink-0 content-start">
        {/* Left Column Settings */}
        <div className="flex-1 space-y-3">
          {/* Card 1: Badge Dimensions */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-500/15 rounded-lg text-blue-400">
                <Settings2 className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-xs font-black text-white uppercase tracking-wider">
                Dimensões do Crachá
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-1">
                  Largura do crachá (mm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="10"
                  max="300"
                  value={badgeConfig.badgeWidth || ""}
                  onChange={(e) => {
                    const valStr = e.target.value;
                    if (valStr === "") {
                      updateBadgeConfig({ badgeWidth: 0 });
                    } else {
                      const parsed = parseFloat(valStr);
                      if (!isNaN(parsed) && parsed > 0) {
                        updateBadgeConfig({ badgeWidth: parsed });
                      }
                    }
                  }}
                  onBlur={() => {
                    if (
                      !badgeConfig.badgeWidth ||
                      badgeConfig.badgeWidth < 10
                    ) {
                      updateBadgeConfig({ badgeWidth: 85.6 });
                    }
                  }}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-blue-400 font-mono font-bold focus:outline-none focus:border-blue-500/50"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-1">
                  Altura do crachá (mm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="10"
                  max="300"
                  value={badgeConfig.badgeHeight || ""}
                  onChange={(e) => {
                    const valStr = e.target.value;
                    if (valStr === "") {
                      updateBadgeConfig({ badgeHeight: 0 });
                    } else {
                      const parsed = parseFloat(valStr);
                      if (!isNaN(parsed) && parsed > 0) {
                        updateBadgeConfig({ badgeHeight: parsed });
                      }
                    }
                  }}
                  onBlur={() => {
                    if (
                      !badgeConfig.badgeHeight ||
                      badgeConfig.badgeHeight < 10
                    ) {
                      updateBadgeConfig({ badgeHeight: 54 });
                    }
                  }}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-blue-400 font-mono font-bold focus:outline-none focus:border-blue-500/50"
                />
              </div>
            </div>

            {/* Default Dimensions Preset Toggles */}
            <div className="grid grid-cols-1 gap-1.5 pt-1">
              <button
                onClick={() => {
                  updateBadgeConfig({
                    badgeWidth: 85.6,
                    badgeHeight: 54,
                    orientation: "portrait",
                  });
                }}
                className={cn(
                  "py-1.5 px-3 rounded-xl border text-center font-black text-[8px] uppercase tracking-wider transition-all",
                  badgeConfig.badgeWidth === 85.6 &&
                    badgeConfig.badgeHeight === 54 &&
                    badgeConfig.orientation === "portrait"
                    ? "bg-blue-600 border-transparent text-white shadow-lg shadow-blue-500/20"
                    : "bg-white/5 border-white/5 text-white/40 hover:bg-white/10",
                )}
              >
                Padrão Cartão Crédito/Crachá (85.6 × 54.0 mm)
              </button>

              <button
                onClick={() => {
                  updateBadgeConfig({
                    badgeWidth: 54,
                    badgeHeight: 85.6,
                    orientation: "portrait",
                  });
                }}
                className={cn(
                  "py-1.5 px-3 rounded-xl border text-center font-black text-[8px] uppercase tracking-wider transition-all",
                  badgeConfig.badgeWidth === 54 &&
                    badgeConfig.badgeHeight === 85.6
                    ? "bg-blue-600 border-transparent text-white shadow-lg shadow-blue-500/20"
                    : "bg-white/5 border-white/5 text-white/40 hover:bg-white/10",
                )}
              >
                Crachá Vertical (54.0 × 85.6 mm)
              </button>
            </div>

            {/* Removed orientation selector as requested */}
          </div>

          {/* Card 3: Visual Style */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-purple-500/15 rounded-lg text-purple-400">
                <Palette className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-[10px] font-black text-white uppercase tracking-wider">
                Estilo Visual
              </h3>
            </div>

            <div className="flex items-center justify-between p-2 bg-black/20 rounded-xl">
              <span className="text-[7px] font-black text-white/40 uppercase tracking-widest leading-none">
                Gradiente
              </span>
              <button
                onClick={() =>
                  updateBadgeConfig({ gradient: !badgeConfig.gradient })
                }
                className={cn(
                  "px-2 py-1 text-[7px] font-black uppercase transition-all rounded-lg border cursor-pointer",
                  badgeConfig.gradient
                    ? "bg-purple-500/10 border-purple-500/20 text-purple-400"
                    : "bg-white/5 border-white/10 text-white/20",
                )}
              >
                {badgeConfig.gradient ? "ON" : "OFF"}
              </button>
            </div>

            <div className="flex flex-col gap-1.5 p-2 bg-black/20 rounded-xl">
              <span className="text-[7px] font-black text-white/40 uppercase tracking-widest leading-none">
                Versão dos Cantos (Formato)
              </span>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => updateBadgeConfig({ cornerStyle: 'v1' })}
                  className={cn(
                    "py-1 px-1.5 text-[8px] font-black uppercase tracking-wider rounded-lg border transition-all cursor-pointer text-center",
                    badgeConfig.cornerStyle !== 'v2'
                      ? "bg-purple-600 border-transparent text-white shadow-lg shadow-purple-500/20"
                      : "bg-[#121212] border-white/5 text-white/40 hover:bg-white/10"
                  )}
                >
                  Versão 1 (Arredondado)
                </button>
                <button
                  type="button"
                  onClick={() => updateBadgeConfig({ cornerStyle: 'v2' })}
                  className={cn(
                    "py-1 px-1.5 text-[8px] font-black uppercase tracking-wider rounded-lg border transition-all cursor-pointer text-center",
                    badgeConfig.cornerStyle === 'v2'
                      ? "bg-purple-600 border-transparent text-white shadow-lg shadow-purple-500/20"
                      : "bg-[#121212] border-white/5 text-white/40 hover:bg-white/10"
                  )}
                >
                  Versão 2 (Reto)
                </button>
              </div>
            </div>

            {/* Palette & Custom Color Pickers */}
            <div className="pt-2 border-t border-white/5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[7px] font-black text-white/40 uppercase tracking-widest leading-none shrink-0">
                  Paleta Rápida
                </span>
                <div className="flex flex-wrap gap-1 justify-end max-w-[190px]">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() =>
                        updateBadgeConfig({
                          primaryColor: preset.primary,
                          secondaryColor: preset.secondary,
                          accentColor: preset.accent,
                          textColor: preset.text,
                          backColor: preset.back,
                        })
                      }
                      title={preset.name}
                      className="w-3.5 h-3.5 rounded-full border border-white/20 hover:scale-125 transition-transform cursor-pointer"
                      style={{ backgroundColor: preset.primary }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <ColorPicker
                  label="Primária"
                  value={badgeConfig.primaryColor}
                  onChange={(val) => updateBadgeConfig({ primaryColor: val })}
                />
                <ColorPicker
                  label="Verso/Fundo"
                  value={badgeConfig.backColor}
                  onChange={(val) => updateBadgeConfig({ backColor: val })}
                />
                <ColorPicker
                  label="Destaque"
                  value={badgeConfig.accentColor}
                  onChange={(val) => updateBadgeConfig({ accentColor: val })}
                />
                <ColorPicker
                  label="Texto"
                  value={badgeConfig.textColor}
                  onChange={(val) => updateBadgeConfig({ textColor: val })}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column Settings */}
        <div className="flex-1 space-y-3">
          {/* Card 2: Field Data (Dados Exibidos) */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-cyan-500/15 rounded-lg text-cyan-400">
                <Sliders className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-xs font-black text-white uppercase tracking-wider">
                Dados Exibidos
              </h3>
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest px-1">
                  Selecionar Colaborador
                </label>
                
                <div className="relative">
                  {/* Custom Dropdown Trigger */}
                  <button
                    type="button"
                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                    className="w-full flex items-center justify-between bg-black/40 border border-white/10 hover:border-cyan-500/30 rounded-xl px-3 py-2 text-xs text-white uppercase font-sans font-bold focus:outline-none transition-all cursor-pointer h-10"
                  >
                    <div className="flex items-center gap-2 text-left truncate">
                      {currentUserObj.id === "colab-sample-999" ? (
                        <div className="w-2 h-2 rounded-full bg-zinc-500 shrink-0" />
                      ) : currentUserObj.isAdmin ? (
                        <div className="w-2 h-2 rounded-full bg-cyan-500 shrink-0 shadow-[0_0_8px_rgba(6,182,212,0.6)] animate-pulse" />
                      ) : (
                        <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      )}
                      <span className="truncate">
                        {currentUserObj.fullName} ({currentUserObj.matricula || currentUserObj.login})
                      </span>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-white/50 shrink-0 ml-1" />
                  </button>

                  {/* Dropdown Menu Overlay */}
                  {isDropdownOpen && (
                    <>
                      {/* Transparent backdrop for clicks outside */}
                      <div 
                        className="fixed inset-0 z-30 cursor-default" 
                        onClick={() => setIsDropdownOpen(false)} 
                      />
                      
                      {/* Dropdown Card */}
                      <div className="absolute left-0 right-0 mt-1.5 bg-zinc-950 border border-white/10 rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] z-40 flex flex-col max-h-[280px] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                        {/* Search Input block */}
                        <div className="p-2 border-b border-white/5 flex items-center gap-2 bg-white/[0.02]">
                          <Search className="w-3.5 h-3.5 text-white/30 shrink-0 ml-1.5" />
                          <input
                            type="text"
                            placeholder="Buscar colaborador..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-transparent border-none text-xs text-white font-sans placeholder-white/20 focus:outline-none focus:ring-0 py-1"
                            autoFocus
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery("")}
                              className="text-[9px] font-black text-white/30 hover:text-white uppercase px-1.5 py-0.5 rounded-md hover:bg-white/5"
                            >
                              Limpar
                            </button>
                          )}
                        </div>

                        {/* scrollable items list */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-1.5 space-y-0.5">
                          {/* Fallback Sample User */}
                          {("exemplo joao de souza silva".includes(searchQuery.toLowerCase()) || searchQuery === "") && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedUserId("colab-sample-999");
                                setIsDropdownOpen(false);
                                setSearchQuery("");
                              }}
                              className={cn(
                                "w-full text-left flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all uppercase cursor-pointer",
                                selectedUserId === "colab-sample-999"
                                  ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                                  : "text-white/60 hover:bg-white/5 border border-transparent"
                              )}
                            >
                              <div className="flex items-center gap-2 truncate">
                                <div className="w-5 h-5 rounded-md bg-zinc-800 flex items-center justify-center text-[9px] font-mono shrink-0">
                                  S
                                </div>
                                <div className="truncate">
                                  <div className="font-bold truncate text-[11px]">JOÃO DE SOUZA SILVA</div>
                                  <div className="text-[8px] text-white/30 font-mono tracking-wider">EXEMPLO • 588398</div>
                                </div>
                              </div>
                              {selectedUserId === "colab-sample-999" && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0 ml-2" />
                              )}
                            </button>
                          )}

                          {/* Map actual system users */}
                          {filteredUsers.length > 0 ? (
                            filteredUsers.map((u) => {
                              const isSelected = selectedUserId === u.id;
                              const initials = u.fullName ? u.fullName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase() : "U";
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedUserId(u.id);
                                    setIsDropdownOpen(false);
                                    setSearchQuery("");
                                  }}
                                  className={cn(
                                    "w-full text-left flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all uppercase cursor-pointer",
                                    isSelected
                                      ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                                      : "text-white/60 hover:bg-white/5 border border-transparent"
                                  )}
                                >
                                  <div className="flex items-center gap-2 truncate">
                                    {u.image ? (
                                      <img 
                                        src={u.image} 
                                        alt="" 
                                        className="w-5 h-5 rounded-md object-cover shrink-0 border border-white/10"
                                        referrerPolicy="no-referrer"
                                      />
                                    ) : (
                                      <div className={cn(
                                        "w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold shrink-0",
                                        u.id === 'admin' ? "bg-cyan-500/20 text-cyan-400" : "bg-neutral-800 text-white/60"
                                      )}>
                                        {initials}
                                      </div>
                                    )}
                                    <div className="truncate">
                                      <div className="font-bold truncate text-[11px] flex items-center gap-1.5">
                                        {u.fullName}
                                        {u.id === 'admin' && (
                                          <span className="text-[7px] bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 px-1 py-0.2 rounded font-mono font-black scale-90">ADM</span>
                                        )}
                                      </div>
                                      <div className="text-[8px] text-white/30 font-mono tracking-wider">
                                        {u.matricula || u.login} • {u.isAdmin ? 'ADMINISTRADOR' : 'COLABORADOR'}
                                      </div>
                                    </div>
                                  </div>
                                  {isSelected && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0 ml-2" />
                                  )}
                                </button>
                              );
                            })
                          ) : (
                            // Empty state
                            filteredUsers.length === 0 && !("exemplo joao de souza silva".includes(searchQuery.toLowerCase()) || searchQuery === "") && (
                              <div className="p-4 text-center text-[9px] font-black text-white/20 uppercase tracking-widest">
                                Nenhum colaborador encontrado
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Config list of checkboxes */}
            <div className="pt-2 border-t border-white/5 space-y-1.5 text-[8.5px]">
              {[
                { label: "Mostrar Foto do Colaborador", key: "showPhoto" },
                { label: "Mostrar Nome do Colaborador", key: "showName" },
                { label: "Mostrar Cargo (Grupo)", key: "showRole" },
                { label: "Mostrar Função Específica", key: "showFunction" },
                { label: "Mostrar Loja / Filial", key: "showStore" },
                { label: "Mostrar Setor / Departamento", key: "showSector" },
                { label: "Mostrar Matrícula (Código)", key: "showMatricula" },
                { label: "Mostrar QR Code no Verso", key: "showQRCode" },
              ].map(({ label, key }) => {
                const isActive = (badgeConfig as any)[key] !== false;
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between text-white/60"
                  >
                    <span className="flex items-center gap-1.5 text-white/50">
                      <CheckCircle2
                        className={cn(
                          "w-3 h-3 shrink-0",
                          isActive ? "text-cyan-400" : "text-white/20",
                        )}
                      />{" "}
                      {label}
                    </span>
                    <button
                      onClick={() => updateBadgeConfig({ [key]: !isActive })}
                      className={cn(
                        "text-[7px] font-bold px-1.5 py-0.5 rounded transition-all active:scale-95 cursor-pointer",
                        isActive
                          ? "text-cyan-400 bg-cyan-500/10"
                          : "text-white/30 bg-white/5",
                      )}
                    >
                      {isActive ? "✓ EXIBIR" : "✕ OCULTAR"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 4: QR Code settings */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-500/15 rounded-lg text-blue-400">
                <QrCodeIcon className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-[10px] font-black text-white uppercase tracking-wider">
                Configuração QR Code
              </h3>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-[7px] font-black text-white/40 uppercase px-1">
                  <span>Tamanho QR FRENTE</span>
                  <span className="text-white/80 font-mono">
                    {badgeConfig.qrCodeSize} px
                  </span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="130"
                  value={badgeConfig.qrCodeSize}
                  onChange={(e) =>
                    updateBadgeConfig({
                      qrCodeSize: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-blue-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[7px] font-black text-white/40 uppercase px-1">
                  <span>Tamanho QR VERSO</span>
                  <span className="text-white/80 font-mono">
                    {badgeConfig.qrCodeSizeBack || 60} px
                  </span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="130"
                  value={badgeConfig.qrCodeSizeBack || 60}
                  onChange={(e) =>
                    updateBadgeConfig({
                      qrCodeSizeBack: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-blue-500"
                />
              </div>

              <div className="flex items-center justify-between p-1.5 bg-black/20 rounded-xl">
                <span className="text-[7px] font-black text-white/40 uppercase tracking-widest leading-none">
                  Visibilidade Geral
                </span>
                <button
                  onClick={() =>
                    updateBadgeConfig({ showQRCode: !badgeConfig.showQRCode })
                  }
                  className={cn(
                    "px-1.5 py-0.5 text-[6.5px] font-black uppercase transition-all rounded-lg border",
                    badgeConfig.showQRCode
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                      : "bg-white/5 border-white/10 text-white/20",
                  )}
                >
                  {badgeConfig.showQRCode ? "VISÍVEL" : "OCULTO"}
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: Módulo de Saída (Ações de Geração) */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-emerald-500/15 rounded-lg text-emerald-400">
                <Printer className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-xs font-black text-white uppercase tracking-wider">
                Módulo de Saída
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 font-sans">
              <button
                type="button"
                onClick={handleGenerateBadgePDF}
                disabled={isGenerating}
                className="py-3 px-4 bg-zinc-900 border border-white/10 hover:border-emerald-500/30 hover:bg-zinc-850 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all duration-155 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Download className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
                {isGenerating ? "Gerando..." : "Gerar PDF"}
              </button>

              <button
                type="button"
                onClick={handlePhysicalPrintBadge}
                className="py-3 px-4 bg-zinc-900 border border-white/10 hover:border-cyan-500/30 hover:bg-zinc-850 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all duration-155 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Printer className="w-4 h-4 text-cyan-400 shrink-0" />
                Imprimir
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Section - Refactored to focus on the Badge Visual, not the Paper */}
      <div className="flex-1 flex flex-col gap-4 min-w-0 overflow-visible lg:overflow-hidden relative bg-black/20 rounded-[2.5rem] border border-white/5">
        {currentUserObj.id === "colab-sample-999" && (
          <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-3 flex items-center justify-center gap-2 relative z-20">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-450 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest text-center">
              PRÉ-VISUALIZAÇÃO — COLABORADOR MODELO (APENAS PARA VISUALIZAR DESIGN)
            </span>
          </div>
        )}
        {/* Background Decoration */}
        <div className="absolute inset-0 z-0 pointer-events-none">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-emerald-500/[0.02] blur-[150px] rounded-full" />
          <div className="absolute -top-40 -left-40 w-80 h-80 bg-purple-500/[0.02] blur-[100px] rounded-full" />
        </div>

        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 sm:p-8 min-h-0 overflow-visible lg:overflow-y-auto custom-scrollbar">
          <div className="flex flex-col xl:flex-row gap-8 xl:gap-14 items-stretch justify-center py-4">
            {/* Frontend Preview */}
            <div className="flex flex-col items-center gap-4 animate-in slide-in-from-bottom-8 duration-500">
              <div className="flex items-center gap-3 bg-white/5 px-4 py-1 rounded-full border border-white/5">
                <span className="text-[8px] font-black text-white/40 uppercase tracking-[0.2em]">
                  Frente do Crachá
                </span>
                <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
              </div>
              <div className={cn(
                "shadow-[0_30px_80px_rgba(0,0,0,0.6)] overflow-hidden hover:scale-[1.02] transition-transform duration-700",
                badgeConfig.cornerStyle === 'v2' ? 'rounded-none' : 'rounded-[1.5rem]'
              )}>
                <Badge
                  user={currentUserObj}
                  role={userRole}
                  config={badgeConfig}
                  viewType="frente"
                  preview={true}
                  ignorePaper={true}
                  id="badge-preview-frente"
                />
              </div>

            </div>

            {/* Divider for XL */}
            <div className="hidden xl:flex flex-col items-center justify-center gap-4 py-6">
              <div className="w-px flex-1 bg-gradient-to-b from-transparent via-white/5 to-transparent" />
              <div className="w-6 h-6 rounded-full bg-white/2 border border-white/5 flex items-center justify-center">
                <RefreshCw className="w-2.5 h-2.5 text-white/10" />
              </div>
              <div className="w-px flex-1 bg-gradient-to-b from-transparent via-white/5 to-transparent" />
            </div>

            {/* Backend Preview */}
            <div className="flex flex-col items-center gap-4 animate-in slide-in-from-bottom-8 duration-700">
              <div className="flex items-center gap-3 bg-white/5 px-4 py-1 rounded-full border border-white/5">
                <span className="text-[8px] font-black text-white/40 uppercase tracking-[0.2em]">
                  Verso do Crachá
                </span>
                <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
              </div>
              <div className={cn(
                "shadow-[0_30px_80px_rgba(0,0,0,0.6)] overflow-hidden hover:scale-[1.02] transition-transform duration-700",
                badgeConfig.cornerStyle === 'v2' ? 'rounded-none' : 'rounded-[1.5rem]'
              )}>
                <Badge
                  user={currentUserObj}
                  role={userRole}
                  config={badgeConfig}
                  viewType="verso"
                  preview={true}
                  ignorePaper={true}
                  id="badge-preview-verso"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status Bar - Compact */}
        <div className="relative z-10 flex items-center justify-between px-8 py-3 bg-white/2 border-t border-white/5 backdrop-blur-sm">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span className="text-[8px] font-black text-white/40 uppercase tracking-widest">
                Preview Live Modo Real
              </span>
            </div>
            <div className="h-3 w-px bg-white/5" />
            <div className="flex items-center gap-2.5">
              <span className="text-[8px] font-black text-white/40 uppercase tracking-widest leading-none">
                DPI: <span className="text-white/80">300 (High)</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">
              LUKASFE INDUSTRIAL SYSTEM v1.2.0
            </span>
          </div>
        </div>
      </div>

    </div>
  );
}
