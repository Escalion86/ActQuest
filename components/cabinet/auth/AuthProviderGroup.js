import PropTypes from 'prop-types'

const variants = {
  vk: { border: 'border-[#2688FF]/55', legend: 'text-[#B8D9FF]' },
  yandex: { border: 'border-[#FC3F1D]/60', legend: 'text-[#FFD3CC]' },
  phone: { border: 'border-[#00D1FF]/35', legend: 'text-[#BFEFFF]' },
}

const AuthProviderGroup = ({ legend, variant, children }) => {
  const colors = variants[variant]

  return (
    <fieldset className={`w-full min-w-0 rounded-3xl border px-3 pb-3 pt-2 ${colors.border}`}>
      <legend className={`mx-auto max-w-full px-2 text-center text-xs font-semibold sm:text-sm ${colors.legend}`}>
        {legend}
      </legend>
      {children}
    </fieldset>
  )
}

AuthProviderGroup.propTypes = {
  legend: PropTypes.string.isRequired,
  variant: PropTypes.oneOf(Object.keys(variants)).isRequired,
  children: PropTypes.node.isRequired,
}

export default AuthProviderGroup
