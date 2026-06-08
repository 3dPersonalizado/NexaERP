import React from "react";
import { useStore, User as SystemUser, BadgeConfig } from "../store";
import { StandardQRCode } from "./StandardQRCode";
import { cn } from "../lib/utils";
import { Shield, QrCode as QrCodeIcon, RefreshCw } from "lucide-react";

interface BadgeProps {
  user?: SystemUser;
  role: string;
  config: BadgeConfig;
  viewType: "frente" | "verso";
  preview?: boolean;
  ignorePaper?: boolean;
  id?: string;
}

export default function Badge({
  user,
  role,
  config,
  viewType,
  preview = false,
  ignorePaper = false,
  id,
}: BadgeProps) {
  const company = useStore((state) => state.company);
  const updateUserQRCode = useStore((state) => state.updateUserQRCode);
  const badges = useStore((state) => state.badges) || [];

  const linkedBadge = user?.badgeId
    ? badges.find((b) => b.id === user.badgeId)
    : null;
  const qrCodeValue = linkedBadge
    ? linkedBadge.codigoCracha
    : user?.qrCodeToken;

  const widthMm = config.badgeWidth || 54;
  const heightMm = config.badgeHeight || 85.6;
  const isHorizontal = widthMm > heightMm;

  // Keep the preview at the actual physical dimensions (1:1 scale) of a badge.
  const previewMultiplier = 1;
  const widthMmScaled = widthMm * previewMultiplier;
  const heightMmScaled = heightMm * previewMultiplier;

  // Standard proportional scaling factor
  // vertical reference is 54mm.
  const scale = (Math.min(widthMm, heightMm) / 54) * previewMultiplier;

  const template = config.template || "corporate";

  // Resolve colors with fallbacks based on template
  const colors = {
    primary:
      config.primaryColor ||
      (template === "modern"
        ? "#4f46e5"
        : template === "simple"
          ? "#f8f8f8"
          : "#059669"),
    secondary:
      config.secondaryColor ||
      (template === "modern"
        ? "#1e1b4b"
        : template === "simple"
          ? "#ffffff"
          : "#064e3b"),
    accent:
      config.accentColor ||
      (template === "modern"
        ? "#818cf8"
        : template === "simple"
          ? "#000000"
          : "#10b981"),
    text: config.textColor || (template === "simple" ? "#000000" : "#ffffff"),
    back:
      config.backColor ||
      (template === "modern"
        ? "#1e1b4b"
        : template === "simple"
          ? "#ffffff"
          : "#064e3b"),
    border: config.borderColor || "rgba(0,0,0,0.1)",
    qrContainer: config.qrContainerColor || "#ffffff",
  };

  const handleGenerateToken = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (user?.id) {
      updateUserQRCode(user.id);
    }
  };

  // Proportional sizing helper functions to prevent overlapping and clipping
  const getFontSize = (basePx: number) => `${basePx * scale}px`;
  const getPadding = (basePx: number) => `${basePx * scale}px`;
  const getMargin = (basePx: number) => `${basePx * scale}px`;
  const getGap = (basePx: number) => `${basePx * scale}px`;
  const getBorderRadius = (basePx: number) => `${basePx * scale}px`;

  // Render Front Content (Frente)
  const renderFront = () => {
    if (isHorizontal) {
      // LANDSCAPE / HORIZONTAL FRONT LAYOUT
      return (
        <div className="w-full h-full flex flex-col items-stretch overflow-hidden select-none">
          {/* Header Banner - Horizontal Style */}
          <div
            className="w-full flex items-center justify-between border-b"
            style={{
              backgroundColor: colors.primary,
              borderColor: "rgba(0,0,0,0.05)",
              color: colors.text,
              height: `${scale * 9.5}mm`,
              minHeight: `${scale * 9.5}mm`,
              paddingLeft: getPadding(10),
              paddingRight: getPadding(10),
              backgroundImage: config.gradient
                ? `linear-gradient(to right, ${colors.primary}, ${colors.secondary})`
                : "none",
            }}
          >
            <h4
              className="font-black uppercase tracking-widest truncate max-w-[70%]"
              style={{ fontSize: getFontSize(9.5) }}
            >
              {config.showRole !== false ? role : "CRACHÁ DE ACESSO"}
            </h4>
            <span
              className="font-black uppercase tracking-[0.12em] border rounded-full px-1.5 py-0.5 whitespace-nowrap"
              style={{
                fontSize: getFontSize(6.5),
                borderColor: `${colors.text}33`,
                opacity: 0.85,
              }}
            >
              Colaborador
            </span>
          </div>

          {/* Body Content Details - Horizontal Split */}
          <div className="flex-1 flex flex-row items-stretch min-h-0">
            {/* Left Column: Frame Photo */}
            {config.showPhoto !== false && (
              <div
                className="flex items-center justify-center shrink-0 border-r"
                style={{
                  width: `${scale * 28}mm`,
                  borderColor: "rgba(0,0,0,0.05)",
                  padding: getPadding(6),
                }}
              >
                <div
                  className={cn(
                    "bg-white flex items-center justify-center relative group",
                    preview && "shadow-inner shadow-black/10",
                  )}
                  style={{
                    width: `${scale * 20}mm`,
                    height: `${scale * 26}mm`,
                    borderRadius: getBorderRadius(8),
                    padding: `${scale * 1}mm`,
                    border: `${scale * 2}px solid ${colors.primary}1A`,
                  }}
                >
                  {user?.image ? (
                    <div
                      className="w-full h-full"
                      style={{
                        borderRadius: getBorderRadius(6),
                        backgroundImage: `url(${user.image})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                        backgroundRepeat: "no-repeat",
                        imageRendering: "auto",
                        transform: "translateZ(0)",
                        backfaceVisibility: "hidden",
                      }}
                      role="img"
                      aria-label={`Foto de ${user.fullName || "User"}`}
                    />
                  ) : (
                    <div
                      className="flex flex-col items-center text-black"
                      style={{ opacity: preview ? 0.2 : 0.8, gap: getGap(3) }}
                    >
                      <Shield
                        style={{
                          width: `${scale * 22}px`,
                          height: `${scale * 22}px`,
                        }}
                      />
                      <span
                        className="font-black uppercase tracking-widest text-center"
                        style={{ fontSize: getFontSize(5.5) }}
                      >
                        Sem Foto
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Right Column: Text Metadata & QR */}
            <div
              className="flex-1 flex flex-col justify-between min-w-0"
              style={{ padding: getPadding(8) }}
            >
              <div
                className="flex-1 flex flex-col justify-center text-left min-w-0"
                style={{ gap: getGap(2) }}
              >
                <span
                  className="font-black uppercase tracking-widest block w-fit"
                  style={{
                    fontSize: getFontSize(6),
                    padding: `${scale * 1}px ${scale * 6}px`,
                    marginBottom: `${scale * 1}px`,
                    borderRadius: getBorderRadius(50),
                    backgroundColor: `${colors.primary}1A`,
                    color: template === "simple" ? "#000000" : colors.primary,
                  }}
                >
                  Identificação
                </span>
                {config.showName !== false && (
                  <h3
                    className="font-black uppercase tracking-tight text-gray-900 leading-tight block w-full truncate"
                    style={{ fontSize: getFontSize(11.5) }}
                  >
                    {user?.fullName || "NOME DO COLABORADOR"}
                  </h3>
                )}
                {config.showFunction !== false && user?.primaryFunction && (
                  <div
                    className="font-bold uppercase text-gray-500 truncate w-full"
                    style={{
                      fontSize: getFontSize(8),
                      marginTop: `${scale * 0.5}px`,
                    }}
                  >
                    {user.primaryFunction}
                  </div>
                )}
              </div>

              {/* Bottom Row inside horizontal details */}
              <div
                className="flex items-center justify-between border-t border-black/5 w-full shrink-0 min-w-0"
                style={{ paddingTop: getPadding(5) }}
              >
                <div
                  className="flex flex-row flex-wrap items-center gap-y-0.5 max-w-[70%] min-w-0"
                  style={{ gap: getGap(8) }}
                >
                  {config.showMatricula !== false && (
                    <div className="text-left min-w-0">
                      <span
                        className="font-black text-gray-400 uppercase tracking-widest block"
                        style={{ fontSize: getFontSize(5.5) }}
                      >
                        Matrícula
                      </span>
                      <span
                        className="font-bold uppercase leading-none text-gray-700 block truncate max-w-[55px]"
                        style={{ fontSize: getFontSize(8) }}
                      >
                        {user?.matricula || user?.login || "---"}
                      </span>
                    </div>
                  )}
                  {config.showStore !== false && user?.loja && (
                    <div className="text-left min-w-0">
                      <span
                        className="font-black text-gray-400 uppercase tracking-widest block"
                        style={{ fontSize: getFontSize(5.5) }}
                      >
                        Loja
                      </span>
                      <span
                        className="font-bold uppercase leading-none text-gray-700 block truncate max-w-[60px]"
                        style={{ fontSize: getFontSize(8) }}
                      >
                        {user.loja}
                      </span>
                    </div>
                  )}
                  {config.showSector !== false && user?.setor && (
                    <div className="text-left min-w-0">
                      <span
                        className="font-black text-gray-400 uppercase tracking-widest block"
                        style={{ fontSize: getFontSize(5.5) }}
                      >
                        Setor
                      </span>
                      <span
                        className="font-bold uppercase leading-none text-gray-700 block truncate max-w-[60px]"
                        style={{ fontSize: getFontSize(8) }}
                      >
                        {user.setor}
                      </span>
                    </div>
                  )}
                </div>

                {/* Micro QR Code */}
                {config.showQRCode &&
                  (qrCodeValue ? (
                    <StandardQRCode
                      value={qrCodeValue}
                      size={
                        (config.qrCodeSize ? config.qrCodeSize * 0.22 : 21) *
                        scale
                      }
                      className="shrink-0"
                    />
                  ) : (
                    <button
                      onClick={handleGenerateToken}
                      className="bg-amber-50 border border-amber-100 flex flex-col items-center justify-center overflow-hidden shrink-0 hover:bg-amber-100 transition-colors"
                      style={{
                        padding: getPadding(4),
                        borderRadius: getBorderRadius(6),
                      }}
                    >
                      <RefreshCw
                        className="text-amber-500"
                        style={{
                          width: `${scale * 10}px`,
                          height: `${scale * 10}px`,
                        }}
                      />
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      );
    } else {
      // PORTRAIT / VERTICAL FRONT LAYOUT
      return (
        <div className="w-full h-full flex flex-col items-center justify-between overflow-hidden select-none">
          {config.showRole !== false ? (
            <div
              className="w-full text-center flex flex-col items-center justify-center shrink-0"
              style={{
                backgroundColor: colors.primary,
                color: colors.text,
                height: `${scale * 12}mm`,
                paddingLeft: getPadding(6),
                paddingRight: getPadding(6),
                backgroundImage: config.gradient
                  ? `linear-gradient(to right, ${colors.primary}, ${colors.secondary})`
                  : "none",
              }}
            >
              <span
                className="font-black uppercase tracking-[0.2em] block"
                style={{
                  fontSize: getFontSize(6.5),
                  opacity: preview ? 0.6 : 1,
                  marginBottom: `${scale * 1}px`,
                }}
              >
                Colaborador
              </span>
              <h4
                className="font-black uppercase tracking-widest leading-none truncate w-full"
                style={{ fontSize: getFontSize(10) }}
              >
                {role}
              </h4>
            </div>
          ) : (
            <div
              className="w-full text-center flex flex-col items-center justify-center shrink-0"
              style={{
                backgroundColor: colors.primary,
                color: colors.text,
                height: `${scale * 7}mm`,
                paddingLeft: getPadding(6),
                paddingRight: getPadding(6),
                backgroundImage: config.gradient
                  ? `linear-gradient(to right, ${colors.primary}, ${colors.secondary})`
                  : "none",
              }}
            >
              <span
                className="font-black uppercase tracking-[0.15em] block"
                style={{ fontSize: getFontSize(7), opacity: preview ? 0.6 : 1 }}
              >
                CRACHÁ DE ACESSO
              </span>
            </div>
          )}

          {template !== "simple" && (
            <div
              className="absolute top-0 left-0 w-full -skew-y-6 pointer-events-none"
              style={{
                backgroundColor: colors.primary,
                opacity: 0.05,
                top: `${scale * 48}px`,
                height: `${scale * 28}px`,
              }}
            />
          )}

          {config.showPhoto !== false && (
            <div
              className="flex-1 flex items-center justify-center z-10 w-full min-h-0"
              style={{ padding: `${scale * 3}px` }}
            >
              <div
                className={cn(
                  "bg-white flex items-center justify-center relative group shrink-0",
                  preview && "shadow-inner shadow-black/10",
                )}
                style={{
                  width: `${scale * 22}mm`,
                  height: `${scale * 29}mm`,
                  borderRadius: getBorderRadius(8),
                  padding: `${scale * 1.2}mm`,
                  border: `${scale * 2}px solid ${colors.primary}1A`,
                }}
              >
                {user?.image ? (
                  <div
                    className="w-full h-full"
                    style={{
                      borderRadius: getBorderRadius(6),
                      backgroundImage: `url(${user.image})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      backgroundRepeat: "no-repeat",
                      imageRendering: "auto",
                      transform: "translateZ(0)",
                      backfaceVisibility: "hidden",
                    }}
                    role="img"
                    aria-label={`Foto de ${user.fullName || "User"}`}
                  />
                ) : (
                  <div
                    className="flex flex-col items-center text-black"
                    style={{ opacity: preview ? 0.2 : 0.8, gap: getGap(4) }}
                  >
                    <Shield
                      style={{
                        width: `${scale * 24}px`,
                        height: `${scale * 24}px`,
                      }}
                    />
                    <span
                      className="font-black uppercase tracking-widest text-center"
                      style={{ fontSize: getFontSize(6.5) }}
                    >
                      Sem Foto
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            className="w-full text-center bg-white border-t border-black/5 z-10 flex flex-col items-center shrink-0"
            style={{ padding: getPadding(8) }}
          >
            <div
              style={{ marginBottom: getMargin(4) }}
              className="flex flex-col items-center w-full"
            >
              <span
                className="font-black uppercase tracking-widest block"
                style={{
                  fontSize: getFontSize(6.5),
                  padding: `${scale * 1}px ${scale * 6}px`,
                  marginBottom: getMargin(2),
                  borderRadius: getBorderRadius(50),
                  backgroundColor: `${colors.primary}1A`,
                  color: template === "simple" ? "#000000" : colors.primary,
                }}
              >
                Identificação
              </span>
              {config.showName !== false && (
                <h3
                  className="font-black uppercase tracking-tight text-gray-900 leading-tight truncate w-full"
                  style={{ fontSize: getFontSize(10.5) }}
                >
                  {user?.fullName || "NOME DO COLABORADOR"}
                </h3>
              )}
              {config.showFunction !== false && user?.primaryFunction && (
                <span
                  className="font-bold text-gray-500 uppercase tracking-wide block truncate w-full mt-0.5"
                  style={{ fontSize: getFontSize(7.5) }}
                >
                  {user.primaryFunction}
                </span>
              )}
            </div>

            {config.showQRCode &&
              (qrCodeValue ? (
                <StandardQRCode
                  value={qrCodeValue}
                  size={
                    (config.qrCodeSize ? config.qrCodeSize * 0.35 : 35) *
                    scale
                  }
                  className="mb-1"
                />
              ) : (
                <button
                  onClick={handleGenerateToken}
                  className="bg-amber-50 border border-amber-100 flex flex-col items-center justify-center overflow-hidden hover:bg-amber-100 transition-colors"
                  style={{
                    marginBottom: getMargin(4),
                    padding: getPadding(3),
                    borderRadius: getBorderRadius(6),
                  }}
                >
                  <RefreshCw
                    className="text-amber-500 mb-0.5"
                    style={{
                      width: `${scale * 11}px`,
                      height: `${scale * 11}px`,
                    }}
                  />
                  <span
                    className="font-black text-amber-600 uppercase font-sans leading-none"
                    style={{ fontSize: getFontSize(6) }}
                  >
                    Sem Crachá
                  </span>
                </button>
              ))}

            <div
              className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-t border-black/5 w-full"
              style={{ paddingTop: getPadding(6) }}
            >
              {config.showMatricula !== false && (
                <div className="text-center">
                  <span
                    className="font-black text-gray-300 uppercase tracking-widest block"
                    style={{ fontSize: getFontSize(6) }}
                  >
                    Matrícula
                  </span>
                  <span
                    className="font-bold uppercase leading-none text-gray-700"
                    style={{ fontSize: getFontSize(8) }}
                  >
                    {user?.matricula || user?.login || "---"}
                  </span>
                </div>
              )}
              {config.showStore !== false && user?.loja && (
                <div className="text-center">
                  <span
                    className="font-black text-gray-300 uppercase tracking-widest block"
                    style={{ fontSize: getFontSize(6) }}
                  >
                    Loja
                  </span>
                  <span
                    className="font-bold uppercase leading-none text-gray-700"
                    style={{ fontSize: getFontSize(8) }}
                  >
                    {user.loja}
                  </span>
                </div>
              )}
              {config.showSector !== false && user?.setor && (
                <div className="text-center">
                  <span
                    className="font-black text-gray-300 uppercase tracking-widest block"
                    style={{ fontSize: getFontSize(6) }}
                  >
                    Setor
                  </span>
                  <span
                    className="font-bold uppercase leading-none text-gray-700"
                    style={{ fontSize: getFontSize(8) }}
                  >
                    {user.setor}
                  </span>
                </div>
              )}
              <div className="text-center">
                <span
                  className="font-black text-gray-300 uppercase tracking-widest block"
                  style={{ fontSize: getFontSize(6) }}
                >
                  Acesso
                </span>
                <span
                  className="font-bold uppercase leading-none text-gray-700"
                  style={{ fontSize: getFontSize(8) }}
                >
                  {user?.isAdmin ? "ADMIN" : "USER"}
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    }
  };

  // Render Back Content (Verso)
  const renderBack = () => {
    if (isHorizontal) {
      // LANDSCAPE / HORIZONTAL BACK LAYOUT
      return (
        <div
          className="w-full h-full flex flex-row items-stretch select-none overflow-hidden"
          style={{ color: colors.text }}
        >
          {/* Left Column: QR Code & Access Badge */}
          <div
            className="flex flex-col items-center justify-center shrink-0 border-r"
            style={{
              width: `${scale * 28}mm`,
              backgroundColor: "rgba(0,0,0,0.12)",
              borderColor: "rgba(255,255,255,0.05)",
              padding: getPadding(8),
              gap: getGap(4),
            }}
          >
            {config.showQRCode ? (
              qrCodeValue ? (
                <StandardQRCode
                  value={qrCodeValue}
                  size={
                    (config.qrCodeSizeBack ? config.qrCodeSizeBack * 0.42 : 42) *
                    scale
                  }
                />
              ) : (
                <button
                  onClick={handleGenerateToken}
                  className="bg-amber-500/10 rounded-xl flex flex-col items-center justify-center border border-dashed border-amber-500/30 hover:bg-amber-500/20 transition-all"
                  style={{
                    width: `${scale * 20}mm`,
                    height: `${scale * 20}mm`,
                  }}
                >
                  <RefreshCw
                    className="text-amber-500"
                    style={{
                      width: `${scale * 16}px`,
                      height: `${scale * 16}px`,
                    }}
                  />
                </button>
              )
            ) : (
              <div
                className="bg-emerald-50/10 rounded-xl flex flex-col items-center justify-center border border-dashed border-emerald-100/20"
                style={{
                  width: `${scale * 20}mm`,
                  height: `${scale * 20}mm`,
                }}
              >
                <QrCodeIcon
                  className="text-emerald-100"
                  style={{
                    width: `${scale * 16}px`,
                    height: `${scale * 16}px`,
                  }}
                />
              </div>
            )}

            <span
              className="font-extrabold uppercase tracking-widest block text-center truncate max-w-full"
              style={{ fontSize: getFontSize(5.5), color: colors.accent }}
            >
              Acesso Digital
            </span>
          </div>

          {/* Right Column: Policies & Metadata Info */}
          <div
            className="flex-1 flex flex-col justify-between min-w-0"
            style={{ padding: getPadding(8) }}
          >
            {/* Slogan details and restricted warnings */}
            <div className="text-left flex flex-col min-w-0" style={{ gap: getGap(2) }}>
              <div
                className="border-b min-w-0"
                style={{
                  borderColor: "rgba(255,255,255,0.08)",
                  paddingBottom: getPadding(3),
                }}
              >
                <h4
                  className="font-black uppercase tracking-[0.15em] truncate max-w-full"
                  style={{
                    fontSize: getFontSize(7),
                    color: colors.accent,
                    opacity: preview ? 0.75 : 1,
                  }}
                >
                  {company.name}
                </h4>
                <h4
                  className="font-black uppercase tracking-widest truncate max-w-full"
                  style={{ fontSize: getFontSize(9.5), color: colors.text }}
                >
                  Identificação Digital
                </h4>
              </div>

              <p
                className="font-medium uppercase leading-tight text-left text-zinc-300"
                style={{
                  fontSize: getFontSize(6.2),
                  opacity: 0.8,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                O uso deste crachá é obrigatório em todas as dependências da
                empresa. Se encontrado, devolva ao RH da {company.name}.
              </p>
            </div>

            {/* Restricted Area Pill */}
            <span
              className="font-black uppercase tracking-widest block w-fit"
              style={{
                fontSize: getFontSize(5.8),
                color: "#ffffff",
                backgroundColor: "rgba(239, 68, 68, 0.4)",
                padding: `${scale * 1}px ${scale * 5}px`,
                borderRadius: getBorderRadius(3),
                marginTop: `${scale * 1}px`,
              }}
            >
              Acesso Restrito
            </span>

            {/* Bottom Panel Emissão/Matrícula */}
            <div
              className="flex items-center justify-between border-t min-w-0"
              style={{
                borderColor: "rgba(255,255,255,0.08)",
                paddingTop: getPadding(4),
              }}
            >
              <div className="text-left min-w-0">
                <span
                  className="font-black uppercase tracking-widest block"
                  style={{ fontSize: getFontSize(5.5), color: colors.accent }}
                >
                  Matrícula
                </span>
                <span
                  className="font-bold uppercase text-zinc-200 block truncate max-w-[80px]"
                  style={{ fontSize: getFontSize(7.5) }}
                >
                  {user?.matricula || user?.login || "---"}
                </span>
              </div>
              <div className="text-right min-w-0">
                <span
                  className="font-black uppercase tracking-widest block"
                  style={{ fontSize: getFontSize(5.5), color: colors.accent }}
                >
                  Emissão
                </span>
                <span
                  className="font-bold uppercase text-zinc-200 block truncate max-w-[80px]"
                  style={{ fontSize: getFontSize(7.5) }}
                >
                  {new Date().toLocaleDateString("pt-BR")}
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    } else {
      // PORTRAIT / VERTICAL BACK LAYOUT
      return (
        <div
          className="w-full h-full flex flex-col items-center justify-between select-none"
          style={{ color: colors.text }}
        >
          {/* Verso Content */}
          <div
            className="w-full text-center border-b shrink-0 flex flex-col items-center justify-center text-current"
            style={{
              backgroundColor: colors.secondary,
              height: `${scale * 12}mm`,
              borderBottomColor: "rgba(255,255,255,0.1)",
              paddingLeft: getPadding(6),
              paddingRight: getPadding(6),
              backgroundImage: config.gradient
                ? `linear-gradient(to bottom, ${colors.secondary}, rgba(0,0,0,0.2))`
                : "none",
            }}
          >
            <h4
              className="font-black uppercase tracking-[0.2em] mb-0.5"
              style={{
                fontSize: getFontSize(7.5),
                color: colors.accent,
                opacity: preview ? 0.6 : 1,
              }}
            >
              {company.name}
            </h4>
            <h4
              className="font-black uppercase tracking-widest leading-none"
              style={{ fontSize: getFontSize(10), color: colors.text }}
            >
              Identificação Digital
            </h4>
          </div>

          <div
            className="flex-1 flex flex-col items-center justify-center z-10 w-full"
            style={{ padding: getPadding(8), gap: getGap(6) }}
          >
            {config.showQRCode ? (
              qrCodeValue ? (
                <StandardQRCode
                  value={qrCodeValue}
                  size={(config.qrCodeSizeBack || 75) * scale * 0.85}
                  className="shrink-0"
                />
              ) : (
                <button
                  onClick={handleGenerateToken}
                  className="bg-amber-500/10 rounded-2xl flex flex-col items-center justify-center border-2 border-dashed border-amber-500/30 hover:bg-amber-500/20 transition-all group shrink-0"
                  style={{
                    width: `${scale * 24}mm`,
                    height: `${scale * 24}mm`,
                  }}
                >
                  <RefreshCw
                    className="text-amber-500/40 group-hover:rotate-180 transition-transform duration-500 mb-1"
                    style={{
                      width: `${scale * 20}px`,
                      height: `${scale * 20}px`,
                    }}
                  />
                  <span
                    className="font-black text-amber-500 uppercase leading-none"
                    style={{ fontSize: getFontSize(6.5) }}
                  >
                    Gerar Token QR
                  </span>
                </button>
              )
            ) : (
              <div
                className="bg-emerald-50/30 rounded-2xl flex flex-col items-center justify-center border-2 border-dashed border-emerald-100 shrink-0"
                style={{
                  width: `${scale * 24}mm`,
                  height: `${scale * 24}mm`,
                }}
              >
                <QrCodeIcon
                  className="text-emerald-100 mb-1"
                  style={{
                    width: `${scale * 20}px`,
                    height: `${scale * 20}px`,
                  }}
                />
                <span
                  className="font-black text-emerald-200 uppercase leading-none"
                  style={{ fontSize: getFontSize(6.5) }}
                >
                  QR Code Oculto
                </span>
              </div>
            )}

            <div
              className="text-center"
              style={{
                paddingLeft: getPadding(6),
                paddingRight: getPadding(6),
              }}
            >
              <span
                className="font-black uppercase tracking-widest block"
                style={{
                  fontSize: getFontSize(8),
                  color: colors.accent,
                  marginBottom: `${scale * 2}px`,
                }}
              >
                Acesso Restrito
              </span>
              <p
                className="font-medium uppercase leading-tight"
                style={{
                  fontSize: getFontSize(6.8),
                  opacity: preview ? 0.6 : 1,
                }}
              >
                O uso deste crachá é obrigatório em todas as dependências da
                empresa. Se encontrado, favor devolver ao RH da {company.name}.
              </p>
            </div>
          </div>

          <div
            className="w-full z-10 border-t shrink-0"
            style={{
              backgroundColor: "rgba(0,0,0,0.1)",
              borderTopColor: "rgba(255,255,255,0.05)",
              padding: getPadding(8),
            }}
          >
            <div className="flex items-center justify-between">
              <div>
                <span
                  className="font-black uppercase tracking-widest block"
                  style={{ fontSize: getFontSize(6.5), color: colors.accent }}
                >
                  Matrícula
                </span>
                <span
                  className="font-bold uppercase"
                  style={{ fontSize: getFontSize(8) }}
                >
                  {user?.matricula || user?.login || "---"}
                </span>
              </div>
              <div className="text-right">
                <span
                  className="font-black uppercase tracking-widest block"
                  style={{ fontSize: getFontSize(6.5), color: colors.accent }}
                >
                  Emissão
                </span>
                <span
                  className="font-bold uppercase"
                  style={{ fontSize: getFontSize(8) }}
                >
                  {new Date().toLocaleDateString("pt-BR")}
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    }
  };

  const content = (
    <div
      className={cn(
        "badge-content relative flex flex-col items-center overflow-hidden w-full h-full",
        !preview && "shadow-none",
      )}
      style={{
        backgroundColor: viewType === "verso" ? colors.back : "#ffffff",
        color: viewType === "verso" ? colors.text : "#000000",
        borderColor: colors.border,
        borderWidth: template === "simple" ? "1px" : "0",
        borderRadius: config.cornerStyle === "v2" ? "0px" : "6mm",
      }}
    >
      {viewType === "verso" ? renderBack() : renderFront()}

      {/* Common Layout Overlays */}
      {config.showCutLines && (
        <div className="absolute inset-0 pointer-events-none print:hidden opacity-20 text-current">
          <div
            className="absolute top-0 left-0 w-4 h-px bg-current"
            style={{ width: `${scale * 16}px` }}
          />
          <div
            className="absolute top-0 left-0 w-px h-4 bg-current"
            style={{ height: `${scale * 16}px` }}
          />
          <div
            className="absolute top-0 right-0 w-4 h-px bg-current"
            style={{ width: `${scale * 16}px` }}
          />
          <div
            className="absolute top-0 right-0 w-px h-4 bg-current"
            style={{ height: `${scale * 16}px` }}
          />
          <div
            className="absolute bottom-0 left-0 w-4 h-px bg-current"
            style={{ width: `${scale * 16}px` }}
          />
          <div
            className="absolute bottom-0 left-0 w-px h-4 bg-current"
            style={{ height: `${scale * 16}px` }}
          />
          <div
            className="absolute bottom-0 right-0 w-4 h-px bg-current"
            style={{ width: `${scale * 16}px` }}
          />
          <div
            className="absolute bottom-0 right-0 w-px h-4 bg-current"
            style={{ height: `${scale * 16}px` }}
          />
        </div>
      )}
    </div>
  );

  const badgeBody = (
    <div
      className={cn(
        "flex bg-white overflow-hidden shrink-0 shadow-2xl",
        (config.paperSize === "58mm" || config.paperSize === "80mm") &&
          !ignorePaper
          ? "w-full"
          : "",
      )}
      style={{
        width:
          (config.paperSize === "58mm" || config.paperSize === "80mm") &&
          !ignorePaper
            ? "100%"
            : `${widthMmScaled}mm`,
        height: `${heightMmScaled}mm`,
        marginTop: !ignorePaper ? `${config.marginTop}mm` : "0",
        boxSizing: "border-box",
        borderRadius: config.cornerStyle === "v2" ? "0px" : "6mm",
      }}
    >
      {content}
    </div>
  );

  if (ignorePaper) {
    return badgeBody;
  }

  return (
    <div
      id={
        id ||
        (viewType === "frente"
          ? "badge-preview-container"
          : "badge-preview-container-verso")
      }
      className={cn("badge-renderer", !preview && "print:m-0")}
    >
      {badgeBody}
    </div>
  );
}
