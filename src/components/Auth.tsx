import React from 'react';
import { LogIn, LogOut, User } from 'lucide-react';
import { motion } from 'motion/react';

export const AuthStatus: React.FC = () => {
  // Simulating a local user for now (future: load from IndexedDB/LocalStorage)
  const [localUser, setLocalUser] = React.useState({
    name: 'Administrador Local',
    role: 'Admin',
    active: true
  });

  return (
    <div className="flex items-center gap-4">
      <div className="flex items-center gap-3 px-4 py-1.5 bg-white/5 border border-white/5 rounded-full">
        <div className="flex flex-col items-end leading-none">
          <span className="text-[9px] font-black text-white/70 uppercase whitespace-nowrap">
            {localUser.name}
          </span>
          <span className="text-[8px] text-emerald-500 uppercase tracking-tighter">Sessão Local</span>
        </div>
        <div className="w-6 h-6 rounded-full border border-white/10 bg-emerald-500/20 flex items-center justify-center text-[10px] font-black text-emerald-500">
          AL
        </div>
      </div>
    </div>
  );
};

export const LoginScreen: React.FC = () => {
  // Placeholder for future local login
  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-6 relative overflow-hidden">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full bg-[#121212] border border-white/10 rounded-3xl p-10 shadow-2xl relative z-10"
      >
        <div className="flex flex-col items-center text-center gap-6">
          <div className="w-16 h-16 bg-emerald-500 rounded-2xl flex items-center justify-center text-black font-extrabold text-3xl">
            Σ
          </div>
          <h1 className="text-2xl font-black text-white tracking-tighter uppercase">Lukasfe ERP</h1>
          <p className="text-sm text-slate-400">
            Estrutura de login local em preparação.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
