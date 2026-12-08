// Each drawing uses a local origin at its support point on the shelf.
export function Textbooks() {
  return (
    <g>
      <path className="shelf-shadow" d="m-59-3 73-31 57 28-72 32z" />
      <g transform="translate(-3 0)">
        <path fill="#444542" d="m-55-4 66-29 50 24v4L-5 25l-50-25z" />
        <path fill="#faf9f3" d="m-54-15 50 23 64-27v13L-5 22l-49-24z" />
        <path fill="#363734" d="M-54-15 13-44l49 24L-5 10z" />
        <path className="shelf-detail" d="m-49-8 39 18m-37-15 35 17m12 2L54-9M4 16 53-5" />
      </g>
      <g transform="translate(3 -15) rotate(-3)">
        <path fill="#777872" d="m-51-5 65-28 44 22v5L-7 23l-44-23z" />
        <path fill="#fff" d="m-50-14 43 21 64-28v14L-7 20-50 0z" />
        <path fill="#c5c5bf" d="m-53-15 65-28 47 22L-7 9z" />
        <path className="shelf-detail" d="m-45-8 34 16m-33-12 25 12M1 11l52-23" />
        <path fill="#343532" d="m24-4 8-3v12l-4-1-4 4z" />
      </g>
      <g transform="translate(-4 -29)">
        <path fill="#282925" d="m-49-2 61-26 45 21v4L-5 24l-44-22z" />
        <path fill="#f6f6f2" d="m-49-12 44 21 61-26v13L-5 21-49 0z" />
        <path fill="#3b3c38" d="m-51-13 63-27 46 22L-5 10z" />
        <g transform="matrix(.93 -.4 .9 .44 -40 -13)" stroke="none">
          <text fill="#fff" fontFamily="Barlow, sans-serif" fontSize="9" fontWeight="700" letterSpacing=".4">CALCULUS</text>
          <path fill="#b5b7ad" d="M0 4h28v1.8H0zm0 4h19v1H0z" />
          <path d="M2 20q8-10 15 0t18 0" stroke="#d4d5ca" fill="none" strokeWidth="1" />
        </g>
        <path className="shelf-detail" d="m-45-6 33 16m12 3 51-22" />
        <path d="m-42-17 45 22" stroke="#aaa" strokeWidth=".8" />
      </g>
    </g>
  );
}

export function Laptop() {
  return (
    <g>
      <path className="shelf-shadow" d="m-72-4 98-43 58 28-98 44z" />
      <path fill="#888b87" d="M-74-9v5q0 2 4 4l48 24q4 2 9 0l94-41q3-1 3-4v-4Z" />
      <path fill="#e9ebe7" d="m-72-12 90-39q4-2 8 0l55 26q4 2 0 4L-14 20q-3 2-8 0l-50-25q-6-4 0-7z" />
      <path fill="none" d="m-65-7 48 23 92-39" stroke="#fafbf8" strokeWidth="1.6" />
      <path fill="#b9bbb6" strokeWidth=".7" d="m-3-18 12-5 8 4-12 5z" />
      <path d="m-62 0 8 4m4 2 5 2" strokeWidth="2" />
      <path d="m22 5 22-10" stroke="#484943" strokeWidth="1" />
    </g>
  );
}

export function Lamp() {
  return (
    <g>
      <ellipse className="shelf-shadow" cx="2" cy="1" rx="28" ry="9" />
      <path fill="#cb9f0c" d="M-24-8v5c0 12 46 11 46-1v-5z" />
      <ellipse fill="#ffdc43" cx="-1" cy="-9" rx="23" ry="8" />
      <ellipse fill="#fff0a0" cx="-5" cy="-12" rx="10" ry="2.6" stroke="none" />
      <path fill="#50514a" d="m-4-11-14-54 4-2L1-12zM-13-66l29-29 3 3-28 30z" />
      <path fill="#ffda38" d="m-10-11-17-52 4-2 18 53zm-12-56 32-31 3 3-31 32z" />
      <path d="m-19-54 10 33m-9-31 5 2-3 5 6 1-3 5 5 1-2 5 4 1" fill="none" strokeWidth="1" />
      <circle fill="#fcda44" cx="-20" cy="-65" r="5.8" /><circle cx="-20" cy="-65" r="1.6" />
      <path fill="#6c6d66" d="m9-99 7-7 9 8-8 8z" />
      <path fill="#ffd520" d="M13-97q7-9 13-3l9 8q8 6 10 14L16-66q1-12-4-20-4-7 1-11z" />
      <path fill="none" stroke="#fff1a6" strokeWidth="3" d="M17-94q4-4 7-2l7 7" />
      <ellipse transform="rotate(-22 31 -72)" fill="#fff4bf" cx="31" cy="-72" rx="17" ry="4.6" />
      <path fill="#fff" d="M26-71q5 6 11-3" strokeWidth="1" />
      <circle cx="-10" cy="-13" r="3.3" fill="#ffdb39" />
    </g>
  );
}

// The origin of each hanging item is its hook's contact with the rail.
export function Headphones() {
  return (
    <g>
      <path d="M-3 2q1-6 4-3 2 1 2 5v17" fill="none" strokeWidth="3.6" />
      <path d="M-3 2q1-5 4-3 1 1 1 5v16" fill="none" stroke="#dedfd7" strokeWidth="1.5" />
      <path fill="#e5e4dc" d="m-15 51 5 1-1 17-5-1zm39-12 5-2 2 17-5 2z" />
      <path fill="#ffd520" d="M-17 54C-16 28-6 16 8 16c16-1 23 10 24 27l-6 1C25 29 19 22 9 22-2 22-8 34-10 55z" />
      <path fill="#3e4039" d="M12 16c12 0 20 12 20 27l-6 1q-1-19-14-23z" />
      <path fill="none" d="M-13 47q3-22 15-26" stroke="#fff0a6" strokeWidth="2" />
      <g transform="rotate(-16 -12 79)">
        <ellipse fill="#45453f" cx="-9" cy="79" rx="14" ry="17" />
        <ellipse fill="#e4b31a" cx="-14" cy="79" rx="12" ry="16" />
        <ellipse fill="#ffdb3f" cx="-17" cy="79" rx="9.5" ry="14" />
      </g>
      <g transform="rotate(7 23 66)">
        <ellipse fill="#ffd745" cx="27" cy="66" rx="12" ry="17" />
        <ellipse fill="#4d4d44" cx="22" cy="66" rx="12" ry="17" />
        <ellipse fill="#373731" cx="22" cy="66" rx="7" ry="12" />
        <path d="M22 56q-5 8-2 17" fill="none" stroke="#65665c" strokeWidth=".9" />
      </g>
      <path d="M2 20q0 8 6 7 6-1 6-9" fill="none" strokeWidth="3.3" />
      <path d="M2 20q0 7 6 6 5-1 5-8" fill="none" stroke="#dedfd7" strokeWidth="1.35" />
    </g>
  );
}

export function Mug() {
  return (
    <g>
      <ellipse className="shelf-shadow" cx="3" cy="0" rx="24" ry="7" />
      <path fill="#ffd520" fillRule="evenodd" d="M14-31c27-17 30 24 0 22l1-5c19 0 19-24 1-11z" />
      <path fill="#ffd520" d="m-20-32 2 25c1 11 32 12 34 0l2-25z" />
      <path d="m-15-24 1 12" fill="none" stroke="#ffef9b" strokeWidth="2.8" />
      <ellipse fill="#fff6ce" cx="-1" cy="-32" rx="19" ry="7.4" />
      <ellipse fill="#504438" cx="-1" cy="-31" rx="15.5" ry="4.8" strokeWidth=".9" />
      <path d="M-12-7q11 5 23 0" fill="none" stroke="#b48d0b" strokeWidth=".8" />
    </g>
  );
}

export function Plant() {
  return (
    <g>
      <ellipse className="shelf-shadow" cx="0" cy="1" rx="22" ry="7" />
      <path fill="#fcf9ed" d="m-20-30 5 26c2 8 27 8 30-1l5-25z" />
      <path fill="#ffe175" d="m-20-30 2 9q18 7 37-1l1-9z" />
      <ellipse fill="#44453c" cx="0" cy="-30" rx="20" ry="7" />
      <g fill="none">
        <path d="M0-30q0-31 15-57M-1-31q-1-29-26-46M2-32q7-20 31-31M0-33q-10-14-27-15" />
      </g>
      <path fill="#e4bf37" d="M10-68q-7-18 11-34 7 25-11 34z" />
      <path fill="#ffdc4b" d="M-7-57q-20-3-28-32 26 5 28 32z" />
      <path fill="#fff1ac" d="M1-54q-14-16-7-38 17 16 7 38z" />
      <path fill="#e9be23" d="M13-51q2-22 29-24-6 22-29 24z" />
      <path fill="#ffe16a" d="M-9-39q-20 2-33-17 23-7 33 17z" />
      <path fill="#ffdb3e" d="M6-39q15-21 35-11Q29-30 6-39z" />
      <path className="shelf-detail" d="m11-69 8-28m-27 39-22-26M1-55l-6-32m19 35 23-19m-48 31-25-13m43 14 27-8M-12-18l2 12m21-13L9-6" />
    </g>
  );
}

export function Hoodie() {
  return (
    <g>
      {/* Bent steel bracket, then the wire hook and wooden hanger. */}
      <path d="M3-1q-4-1-4 4v16q0 6-5 6h-4q-3 0-3-6" fill="none" strokeWidth="3.8" />
      <path d="M3-1q-4-1-4 4v16q0 6-5 6h-4q-3 0-3-6" fill="none" stroke="#e0e1d9" strokeWidth="1.6" />
      <path d="M-13 27q4-6 9-2 5 5-1 10-3 2-3 7" fill="none" strokeWidth="2.6" />
      <g transform="translate(-8 42) scale(.46) translate(-196 -82)" strokeWidth="3.2">
        <path fill="#daaf71" d="M147 117q20-15 32-29 6-9 16-7 11 1 16 12l22 29-8 8-31-24-37 20z" />
        <path fill="#cf9c20" d="M142 114q8-11 18-10l3 13 31-12 24 20 13-13q15 1 23 16l-61 45-45-27z" />

        {/* Dropped shoulders and two long sleeves hang freely from the hanger. */}
        <path fill="#ffd520" d="M140 109q-23 6-36 20-11 11-15 35L62 340q-4 22 3 29 13 11 36 6l5-32-1 35q0 15 12 23 66 35 143 34 15 0 18-18l4 12q5 16 24 15l19-3q10-3 10-18-1-85-27-222-5-30-20-44-12-12-32-22l-35-13-45 24z" />
        <path fill="#edbc21" stroke="none" d="M101 361q9-95 8-143 6 80-3 146l-4 10zm165-92q10 63 14 135l-3 15q-3-78-11-150z" />
        <path fill="none" d="M106 146q-1 12 2 22m-1 13q6 66-6 189m161-135q0 48 17 178m6-237q-15 10-22 41" strokeWidth="2.4" />

        {/* A dark shell with a narrow marginal ring and three rows of scutes. */}
        <g transform="rotate(-7 182 248)">
          <path fill="#292a25" d="M182 179c31 0 50 33 50 71 0 39-21 68-51 68-31 0-50-30-50-68 0-40 20-71 51-71z" stroke="none" />
          <g fill="none" stroke="#f5cb37" strokeWidth="2.65">
            <path d="M182 186c26 0 43 29 43 64s-18 61-44 61-43-26-43-61c0-36 18-64 44-64z" />
            <path d="m172 202 24 4 9 17-12 13-25-4-8-16zm-4 30-10 13 9 17 25 5 10-14-9-17m-26 26-10 13 10 17 22 4 12-13-9-16" />
            <path d="m172 202-6-13m30 17 8-11m1 28 15 4m-18 26 22 6m-23 24 14 6m-26 7 6 13m-28-17-9 10m-1-27-16-4m17-26-20-5m22-24-14-5" />
          </g>
        </g>

        {/* Folded hood and gold cords overlap the upper edge of the chest print. */}
        <path fill="#ffdc42" d="M135 111q-4-10 7-18 8-9 32-8l-9 13q-10 12 3 32l10 17-9 7q-21-18-34-43z" />
        <path fill="#ffdc42" d="M173 150q22-22 45-30l18-7-13-18q20 1 29 12 5 7 6 17 9 5 9 16-23-5-60 8l-24 9z" />
        <path fill="none" d="M156 96q-10 8 4 31m70-5 15-5m-44 28q14-12 27-15" strokeWidth="2" />
        <path fill="none" d="M169 145q-6 13-4 32l-1 29m34-55q-5 22-1 40l1 17" strokeWidth="6" />
        <path fill="none" d="M169 145q-6 13-4 32l-1 29m34-55q-5 22-1 40l1 17" stroke="#e9bd39" strokeWidth="2.2" />

        <path fill="none" d="M137 324q-5 24-21 39l2 25m24-66 71 20m6 3q4 32 23 52l-3 28" strokeWidth="2.8" />
        <path fill="#ebb720" stroke="none" d="M132 377q16 16 45 34-26-3-42-23z" />
        <path fill="#f8cc37" d="M110 391q45 23 108 36 31 6 56-3l-2 20q-2 10-22 9-70-4-139-34zM65 366q15 10 34 9l-5 20q-9 6-31-5zm225 70q19 6 40-2l1 26q-19 8-36 2z" />
        <path fill="none" strokeWidth="2" d="m71 372-4 18m10-16-4 19m11-17-4 18m10-17-3 18m32 4 1 20m11-14v20m12-16 1 21m12-16v20m12-16v21m12-17v21m12-18v20m13-16v20m12-18v21m12-19v21m12-20v21m13-20-1 19m12-21-1 19M298 442l2 18m5-18 2 19m5-20 2 20m5-21 2 19m4-21 1 19" />
      </g>
    </g>
  );
}

export function Stool() {
  return (
    <g>
      <ellipse className="shelf-shadow" cx="0" cy="76" rx="41" ry="13" transform="rotate(-11 0 76)" />
      <path fill="#b19060" d="m-16 0 6-2-1 67q-3 3-6 1zm36-4 6 1 13 64q-1 4-6 4z" />
      <path fill="#ddc394" d="m-28 3 8 4-14 78q-4 5-8 1zm42 5 8-3 11 74q-2 5-7 4z" />
      <path fill="#f2c119" d="M-39-5V3c0 18 76 17 76-5v-8z" />
      <ellipse fill="#ffda36" cx="-1" cy="-7" rx="38.5" ry="14" transform="rotate(-5 -1 -7)" />
      <ellipse fill="none" cx="-1" cy="-7" rx="32" ry="10" transform="rotate(-5 -1 -7)" stroke="#b59a39" strokeWidth=".8" />
      <path className="shelf-detail" d="m-25 16-9 48m53-40 6 44m-54-61q18 7 39 2" />
      <g fill="#8c772e" stroke="none"><circle cx="-24" cy="-6" r="1.3" /><circle cx="18" cy="-5" r="1.3" /><circle cx="4" cy="-15" r="1" /></g>
    </g>
  );
}

export function Backpack() {
  return (
    <g transform="rotate(8)">
      <ellipse className="shelf-shadow" cx="0" cy="0" rx="43" ry="9" />
      <path fill="#4b4940" d="M5-96q37-10 39 37l6 41q0 10-8 16l-7-2q6-10 5-18l-8-42q-4-22-20-21z" />
      <path fill="#9e8637" d="M-2-94q-6-21 9-24 15-1 15 22l-6 1q-1-20-9-17-6 2-3 17z" />
      <path fill="#d8ac26" d="M-29-75q4-20 24-24 25-7 35 12 5 11 8 39l4 33q-3 13-24 17l-48-7z" />
      <path fill="#ffda3b" d="M-33-60q0-35 23-39 29-6 34 38l4 48q0 13-19 15l-34-2q-13-2-13-13z" />
      <path fill="#eac12a" d="M-32-70q15 8 48 0l5 17q-31 10-55-1z" strokeWidth="1.1" />
      <path fill="#4c4b43" d="m-14-81 16-1 1 7-17 1z" />
      <path d="m-10-78 9-.5" stroke="#eee4b9" strokeWidth="1" />
      <path fill="#ffe368" d="M-30-34q3-9 13-10l23-1q12 1 14 14l1 19q-5 12-24 11l-22-1q-9-1-9-11z" />
      <path d="M-28-30q14 3 43-3m-42 6q12 3 40-2" fill="none" strokeWidth="1" />
      <path fill="#484840" d="m8-34 5-1-2 9-3 1zm15-37 4-2 2 10-3 1z" />
      <path fill="none" d="M-24-86q23-27 39 5m14 21 3 40m-52 17q18 0 31-3" strokeWidth="1" />
      <path className="shelf-detail" d="M-30-39q4-6 12-7m49 31 5-3m-6-7 5-2m-7-5 6-3m-7-5 6-3" />
    </g>
  );
}
