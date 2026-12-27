export function Art() {
  return (
    <svg className="mx-auto w-full max-w-md" viewBox="0 0 400 425" aria-hidden="true">
      <defs>
        <clipPath id="arch">
          <path d="M0 425V200a200 200 0 0 1 400 0v225Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#arch)">
        <path fill="#f7e6bf" d="M0 0h400v425H0z" />
        <circle fill="#fc8c4b" cx="242" cy="155" r="78" />
        <path fill="#dd9b62" d="M0 244 105 141 213 256 342 156 400 242V425H0Z" />
        <path fill="#57877b" d="M0 202Q96 204 208 277T400 258V425H0Z" />
        <path fill="#214c43" d="M0 408Q165 240 400 231V425H0Z" />
        <path fill="#a9c4a5" d="M65 425Q74 352 210 309T266 254Q392 273 253 326T206 425Z" />
      </g>
    </svg>
  )
}
