import type { CSSProperties } from "react";

type Props = { label?: string; kind?: string; size?: number; className?: string };

// Elite Connectere identity: blue, white and red across every illustration.
const BLUE = "#1557A6";
const NAVY = "#0B2F5B";
const RED = "#E53945";

function resolveKind(label = "", kind = "") {
  const key = (kind || label).toLowerCase();
  if (/learn more|learning|app guide|education|manual/.test(key)) return "learning";
  if (/background worker|railway|server worker/.test(key)) return "worker";
  if (/rex|assistant|robot/.test(key)) return "rex";
  if (/gmail|mail profile/.test(key)) return "gmail";
  if (/company|workspace home|organisation|organization/.test(key)) return "company";
  if (/subscription|payment|billing|wallet|plan/.test(key)) return "subscription";
  if (/support|appeal|help/.test(key)) return "support";
  if (/account|profile|security/.test(key)) return "account";
  if (/chat|message/.test(key)) return "chat";
  if (/radar|monitor|campaign intelligence/.test(key)) return "radar";
  if (/range|scope|target|batch size|campaign range size/.test(key)) return "range";
  if (/rotation/.test(key)) return "rotation";
  if (/engine/.test(key)) return "engine";
  if (/vault|quarantine/.test(key)) return "vault";
  if (/protection|shield/.test(key)) return "protection";
  if (/erase|delete|remove|removal/.test(key)) return "erase";
  if (/activity/.test(key)) return "activity";
  if (/tracker|campaign/.test(key)) return "tracker";
  if (/planner|scratchpad|note/.test(key)) return "planner";
  if (/reset/.test(key)) return "reset";
  if (/logout|sign out/.test(key)) return "logout";
  if (/smart fill|smartfill|history|saved recipient lists/.test(key)) return "smartfill";
  if (/notification|sound|bell/.test(key)) return "notifications";
  if (/ambient|night mode|colour|color/.test(key)) return "ambience";
  if (/hotspot|share|team/.test(key)) return "hotspot";
  if (/tour|guide/.test(key)) return "tour";
  if (/sending|send/.test(key)) return "sending";
  if (/feature controls|tools|visibility/.test(key)) return "tools";
  if (/appearance|theme|display/.test(key)) return "appearance";
  if (/export|backup|download/.test(key)) return "export";
  if (/cache|clean/.test(key)) return "cache";
  if (/refresh|reload/.test(key)) return "refresh";
  return "settings";
}

/** Distinct, legible feature artwork in the Elite Connectere blue/white/red palette. */
export function FeatureAvatar({ label, kind, size = 40, className = "" }: Props) {
  const id = resolveKind(label, kind);
  const style: CSSProperties = { width: size, height: size, flex: "0 0 auto" };
  return (
    <span aria-hidden="true" className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-[13px] border border-blue-100 shadow-[0_3px_10px_rgba(11,47,91,0.18)] ${className}`} style={{ ...style, background: "linear-gradient(145deg,#FFFFFF 0%,#EAF2FC 72%,#FDEBED 100%)" }}>
      <svg viewBox="0 0 48 48" width={size * .94} height={size * .94} fill="none" role="presentation">
        {id === "worker" ? <>
          <rect x="7" y="9" width="34" height="10" rx="3" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <rect x="7" y="22" width="34" height="10" rx="3" fill={NAVY} stroke={BLUE} strokeWidth="2.2"/>
          <circle cx="13" cy="14" r="1.8" fill={RED}/><circle cx="13" cy="27" r="1.8" fill="#7CE0A3"/>
          <path d="M19 14H34M19 27H34" stroke={BLUE} strokeWidth="1.8" strokeLinecap="round"/>
          <path d="M19 27H34" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
          <path d="M14 39H34" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round"/><path d="M24 32V39" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M33 36L36 39L41 33" stroke={RED} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "rex" ? <>
          <path d="M24 4 29 8 36 8 38 15 43 20 40 26 42 33 35 37 32 43 24 41 16 43 13 37 6 33 8 26 5 20 10 15 12 8 19 8Z" fill="#DCEBFC" stroke={BLUE} strokeWidth="1.8"/>
          <rect x="10" y="13" width="28" height="23" rx="8" fill="white" stroke={BLUE} strokeWidth="2.5"/>
          <rect x="15" y="19" width="18" height="9" rx="4.5" fill={NAVY}/><circle cx="20" cy="23.5" r="2" fill="white"/><circle cx="28" cy="23.5" r="2" fill="white"/>
          <path d="M19 32Q24 36 29 32" stroke={RED} strokeWidth="2.4" strokeLinecap="round"/><path d="M24 7V12" stroke={RED} strokeWidth="2.5" strokeLinecap="round"/>
          <circle cx="35" cy="14" r="3" fill={RED} stroke="white" strokeWidth="1.2"/>
        </> : id === "gmail" ? <>
          <rect x="5" y="10" width="38" height="28" rx="6" fill="white" stroke={BLUE} strokeWidth="1.8"/>
          <path d="M8 15 24 28 40 15" stroke={RED} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M8 16V34M40 16V34" stroke={BLUE} strokeWidth="4" strokeLinecap="round"/>
          <path d="M8 34V15L24 28 40 15V34" stroke={RED} strokeWidth="1.7" strokeLinejoin="round"/>
        </> : id === "company" ? <>
          <path d="M5 41V16L24 5 43 16V41Z" fill="white" stroke={BLUE} strokeWidth="2.4" strokeLinejoin="round"/>
          <path d="M10 18 24 10 38 18" stroke={RED} strokeWidth="2.5" strokeLinecap="round"/>
          <path d="M11 22H18V29H11ZM21 22H27V29H21ZM30 22H37V29H30Z" fill="#BFD7F5" stroke={BLUE} strokeWidth="1.3"/>
          <path d="M19 41V33Q19 30 24 30Q29 30 29 33V41" fill="#DCEBFC" stroke={BLUE} strokeWidth="1.8"/>
          <path d="M24 3V9M24 3 33 6 24 9" stroke={RED} strokeWidth="2" strokeLinejoin="round"/>
        </> : id === "subscription" ? <>
          <rect x="5" y="10" width="38" height="28" rx="5" fill={NAVY} stroke={BLUE} strokeWidth="1.5"/>
          <path d="M6 18H42" stroke="white" strokeWidth="4"/><path d="M12 27H23" stroke="white" strokeWidth="2.4" strokeLinecap="round"/>
          <circle cx="34" cy="29" r="5" fill={RED} stroke="white" strokeWidth="1.5"/><path d="M34 26V32M32 28H36" stroke="white" strokeWidth="1.4" strokeLinecap="round"/>
        </> : id === "support" ? <>
          <path d="M8 25V22Q8 8 24 8Q40 8 40 22V25" stroke={BLUE} strokeWidth="4" strokeLinecap="round"/>
          <rect x="5" y="22" width="9" height="14" rx="4" fill={RED} stroke={BLUE} strokeWidth="1.5"/><rect x="34" y="22" width="9" height="14" rx="4" fill={RED} stroke={BLUE} strokeWidth="1.5"/>
          <path d="M35 35Q32 41 23 40H19" stroke={BLUE} strokeWidth="2.3" strokeLinecap="round"/><circle cx="17" cy="40" r="2.5" fill={RED}/>
        </> : id === "account" ? <>
          <circle cx="24" cy="16" r="8" fill="#DCEBFC" stroke={BLUE} strokeWidth="2"/>
          <path d="M8 41Q9 27 24 27Q39 27 40 41Z" fill={NAVY} stroke={BLUE} strokeWidth="2"/>
          <path d="m17 29 7 7 7-7" stroke="white" strokeWidth="2.3" strokeLinecap="round"/><circle cx="36" cy="13" r="5" fill={RED} stroke="white" strokeWidth="1.5"/>
        </> : id === "chat" ? <>
          <path d="M7 11Q7 7 12 7H36Q41 7 41 12V29Q41 34 36 34H21L11 41V34Q7 33 7 29Z" fill="white" stroke={BLUE} strokeWidth="2.4"/>
          <circle cx="17" cy="21" r="2.5" fill={RED}/><circle cx="24" cy="21" r="2.5" fill={BLUE}/><circle cx="31" cy="21" r="2.5" fill={RED}/>
        </> : id === "radar" ? <>
          <circle cx="24" cy="24" r="18" fill="white" stroke={BLUE} strokeWidth="2.2"/><circle cx="24" cy="24" r="12" stroke="#9ABCE8" strokeWidth="1.8"/><circle cx="24" cy="24" r="5" stroke={BLUE} strokeWidth="1.8"/>
          <path d="M24 24 37 12" stroke={RED} strokeWidth="3.5" strokeLinecap="round"/><circle cx="37" cy="12" r="3" fill={RED}/>
        </> : id === "range" ? <>
          <path d="M7 13H41M7 24H41M7 35H41" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round"/>
          <path d="M12 8V18M36 8V18M19 19V29M29 19V29M12 30V40M36 30V40" stroke={RED} strokeWidth="2.6" strokeLinecap="round"/>
          <path d="M12 13H36V24H29V35H12Z" fill="#DCEBFC" fillOpacity=".85" stroke={BLUE} strokeWidth="1.4"/>
          <circle cx="12" cy="13" r="3.2" fill={RED} stroke="white" strokeWidth="1.2"/><circle cx="36" cy="35" r="3.2" fill={RED} stroke="white" strokeWidth="1.2"/>
        </> : id === "rotation" ? <>
          <path d="M7 14H11C18 14 18 34 26 34H37" stroke={BLUE} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="m31 28 6 6-6 6" stroke={BLUE} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M7 34H11C18 34 18 14 26 14H37" stroke={RED} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="m31 8 6 6-6 6" stroke={RED} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "engine" ? <>
          <circle cx="24" cy="24" r="15" fill="white" stroke={BLUE} strokeWidth="2.5"/><circle cx="24" cy="24" r="6" fill="#DCEBFC" stroke={BLUE} strokeWidth="2"/>
          <path d="M24 4V9M24 39V44M4 24H9M39 24H44M10 10 14 14M34 34 38 38M38 10 34 14M14 34 10 38" stroke={RED} strokeWidth="3" strokeLinecap="round"/>
        </> : id === "vault" ? <>
          <path d="M8 17 24 7 40 17V34L24 43 8 34Z" fill={NAVY} stroke={BLUE} strokeWidth="2"/>
          <circle cx="24" cy="25" r="9" fill="white" stroke={RED} strokeWidth="2.5"/><circle cx="24" cy="25" r="3" fill={BLUE}/>
          <path d="M24 16V12M24 38V34M15 25H11M37 25H33" stroke="white" strokeWidth="2"/>
        </> : id === "protection" ? <>
          <path d="M24 5 40 11V23Q39 35 24 43Q9 35 8 23V11Z" fill="white" stroke={BLUE} strokeWidth="2.5"/>
          <path d="m15 24 6 6 12-13" stroke={RED} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "erase" ? <>
          <path d="m10 28 16-17Q29 8 33 12L39 18Q42 21 38 25L22 41H12L7 36Z" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="m22 17 12 12M12 34H22" stroke={RED} strokeWidth="3" strokeLinecap="round"/>
        </> : id === "activity" ? <>
          <rect x="6" y="8" width="36" height="32" rx="5" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M11 25H17L21 16 27 32 31 23H37" stroke={RED} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "tracker" ? <>
          <path d="M9 8H35L40 13V40H9Z" fill="white" stroke={BLUE} strokeWidth="2.2"/><path d="M35 8V14H40" stroke={BLUE} strokeWidth="2"/>
          <circle cx="23" cy="26" r="9" stroke={BLUE} strokeWidth="2"/><circle cx="23" cy="26" r="4" fill={RED}/><path d="M23 14V17M23 35V38M11 26H14M32 26H35" stroke={BLUE} strokeWidth="1.8"/>
        </> : id === "planner" ? <>
          <rect x="8" y="8" width="32" height="33" rx="4" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M16 6V13M32 6V13M8 17H40" stroke={RED} strokeWidth="2.5" strokeLinecap="round"/>
          <path d="m14 25 3 3 5-6M26 26H34M14 35H34" stroke={BLUE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "reset" ? <>
          <path d="M37 19A14 14 0 0 0 12 15L8 20M8 20V11M8 20H17" stroke={BLUE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M11 29A14 14 0 0 0 36 33L40 28M40 28V37M40 28H31" stroke={RED} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "logout" ? <>
          <path d="M25 7H12Q8 7 8 12V36Q8 41 12 41H25" stroke={BLUE} strokeWidth="2.6" strokeLinecap="round"/>
          <path d="M20 24H41M34 17 41 24 34 31" stroke={RED} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "smartfill" ? <>
          <rect x="7" y="9" width="34" height="30" rx="4" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M13 17H27M13 23H23M13 30H25" stroke={BLUE} strokeWidth="2" strokeLinecap="round"/>
          <circle cx="34" cy="29" r="7" fill={RED}/><path d="m31 29 2 2 4-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "notifications" ? <>
          <path d="M12 32H36L33 27V20Q33 11 24 11Q15 11 15 20V27Z" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M20 36Q24 42 28 36" stroke={RED} strokeWidth="2.8" strokeLinecap="round"/><path d="M37 12 41 8M11 12 7 8" stroke={RED} strokeWidth="2.3" strokeLinecap="round"/>
        </> : id === "ambience" ? <>
          <path d="M24 24V6A18 18 0 0 0 8.4 33Z" fill={BLUE} stroke="white" strokeWidth="1.2"/>
          <path d="M24 24 8.4 33A18 18 0 0 0 39.6 33Z" fill="white" stroke={BLUE} strokeWidth="1.2"/>
          <path d="M24 24 39.6 33A18 18 0 0 0 24 6Z" fill={RED} stroke="white" strokeWidth="1.2"/>
          <circle cx="24" cy="24" r="3.5" fill={NAVY} stroke="white" strokeWidth="1.4"/>
        </> : id === "hotspot" ? <>
          <path d="M7 19Q24 4 41 19M12 25Q24 14 36 25M18 31Q24 26 30 31" stroke={BLUE} strokeWidth="3" strokeLinecap="round"/>
          <circle cx="24" cy="37" r="3.5" fill={RED}/><path d="M24 34V29" stroke={RED} strokeWidth="2.5"/>
        </> : id === "tour" ? <>
          <path d="M24 43S8 27 8 18A16 16 0 1 1 40 18C40 27 24 43 24 43Z" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <circle cx="24" cy="18" r="6" fill={RED}/><path d="M21 18H27M24 15V21" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
        </> : id === "sending" ? <>
          <path d="M5 22 43 6 31 43 23 28Z" fill="white" stroke={BLUE} strokeWidth="2.3" strokeLinejoin="round"/>
          <path d="M23 28 43 6" stroke={RED} strokeWidth="3" strokeLinecap="round"/><path d="M11 30 18 28" stroke={RED} strokeWidth="2" strokeLinecap="round"/>
        </> : id === "tools" ? <>
          <rect x="5" y="7" width="38" height="34" rx="8" fill={NAVY} stroke={BLUE} strokeWidth="2.2"/>
          <path d="M5 16Q5 12 9 12H39Q43 12 43 16V19H5Z" fill={BLUE}/>
          <rect x="11" y="23" width="10" height="11" rx="2.5" fill="white"/>
          <rect x="27" y="23" width="10" height="11" rx="2.5" fill="#DCEBFC"/>
          <path d="M16 25V31M13 28H19" stroke={RED} strokeWidth="2" strokeLinecap="round"/>
          <path d="M30 26H34M30 29H34M30 32H33" stroke={BLUE} strokeWidth="1.5" strokeLinecap="round"/>
          <circle cx="24" cy="37" r="2.2" fill={RED} stroke="white" strokeWidth="1"/>
        </> : id === "appearance" ? <>
          <rect x="5" y="7" width="38" height="28" rx="3.5" fill="white" stroke={BLUE} strokeWidth="2.4"/>
          <path d="M9 12H39" stroke={RED} strokeWidth="2.2"/><rect x="10" y="16" width="9" height="13" rx="1.5" fill="#DCEBFC" stroke={BLUE} strokeWidth="1.2"/>
          <path d="M23 18H37M23 22H34M23 26H37" stroke={BLUE} strokeWidth="1.8" strokeLinecap="round"/>
          <path d="M19 35V40M29 35V40M15 40H33" stroke={BLUE} strokeWidth="2.2" strokeLinecap="round"/>
          <circle cx="14.5" cy="22.5" r="2" fill={RED}/>
        </> : id === "export" ? <>
          <path d="M11 6H28L38 16V41H11Z" fill="white" stroke={BLUE} strokeWidth="2.2"/><path d="M28 6V16H38" stroke={BLUE} strokeWidth="2"/>
          <path d="M24 20V34M18 28 24 34 30 28" stroke={RED} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "cache" ? <>
          <path d="M12 10H36V38H12Z" fill="white" stroke={BLUE} strokeWidth="2.2"/><path d="M17 16H31M17 22H31M17 28H27" stroke={BLUE} strokeWidth="2" strokeLinecap="round"/>
          <path d="M31 31 36 36M36 31 31 36" stroke={RED} strokeWidth="2.5" strokeLinecap="round"/>
        </> : id === "refresh" ? <>
          <path d="M37 19A14 14 0 0 0 12 15L8 20M8 20V11M8 20H17" stroke={BLUE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M11 29A14 14 0 0 0 36 33L40 28M40 28V37M40 28H31" stroke={RED} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </> : id === "learning" ? <>
          <path d="M5 13Q15 8 24 14Q33 8 43 13V38Q33 33 24 39Q15 33 5 38Z" fill="white" stroke={BLUE} strokeWidth="2.4" strokeLinejoin="round"/>
          <path d="M24 14V39M10 18Q17 16 20 20M10 24Q17 22 20 26M28 20Q34 16 39 18M28 26Q34 22 39 24" stroke={BLUE} strokeWidth="1.8" strokeLinecap="round"/>
          <path d="M34 5 36 9 40 11 36 13 34 17 32 13 28 11 32 9Z" fill={RED} stroke="white" strokeWidth="1.2" strokeLinejoin="round"/>
          <path d="M12 8 13 10 15 11 13 12 12 14 11 12 9 11 11 10Z" fill={RED}/>
        </> : id === "settings" ? <>
          <path d="M28 5a13 13 0 0 0-10.5 20L7.8 34.7a4.8 4.8 0 0 0 6.8 6.8l9.7-9.7A13 13 0 0 0 41 16l-8.4 8.4-8-8L33 8A13 13 0 0 0 28 5Z" fill="white" stroke={BLUE} strokeWidth="2.5" strokeLinejoin="round"/>
          <path d="m11 35 3 3M22 25l4 4" stroke={RED} strokeWidth="2.8" strokeLinecap="round"/>
        </> : <>
          <rect x="7" y="8" width="34" height="32" rx="7" fill="white" stroke={BLUE} strokeWidth="2.2"/>
          <path d="M15 18H33M15 24H33M15 30H27" stroke={RED} strokeWidth="2.5" strokeLinecap="round"/>
        </>}
      </svg>
    </span>
  );
}
