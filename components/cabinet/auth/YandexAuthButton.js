import Image from 'next/image'
import PropTypes from 'prop-types'

const YandexAuthButton = ({ onClick, disabled, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="relative flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-white px-9 py-2.5 text-center text-sm font-semibold text-black transition-colors duration-150 enabled:hover:bg-[#F2F2F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FC3F1D] disabled:cursor-not-allowed disabled:opacity-60"
  >
    <Image
      src="/img/auth/yandex-sign.svg"
      alt=""
      width={24}
      height={24}
      className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full"
    />
    {children}
  </button>
)

YandexAuthButton.propTypes = {
  onClick: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  children: PropTypes.node.isRequired,
}

export default YandexAuthButton
