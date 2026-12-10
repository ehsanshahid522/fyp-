const jwt = require('jsonwebtoken');
const User = require('../models/User');
const JWT_SECRET = process.env.JWT_SECRET;
const VALID_ROLES = new Set(['DRIVER', 'MECHANIC', 'ADMIN']);

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured before starting the backend.');
}

const protect = async (req, res, next) => {
  const authorization = req.get('authorization');
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer ([^\s]+)$/i)
    : null;

  if (!match) {
    return res.status(401).json({
      message: 'Not authorized, a valid bearer token is required.',
      code: 'AUTH_TOKEN_REQUIRED',
    });
  }

  let claims;
  try {
    claims = jwt.verify(match[1], JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    console.warn('JWT authentication rejected:', error.name || 'UnknownError');
    return res.status(401).json({
      message: 'Not authorized, token is invalid or expired.',
      code: 'AUTH_TOKEN_INVALID',
    });
  }

  if (
    !claims
    || typeof claims !== 'object'
    || typeof claims.id !== 'string'
    || !claims.id.trim()
    || claims.id.length > 128
  ) {
    return res.status(401).json({
      message: 'Not authorized, token identity is invalid.',
      code: 'AUTH_IDENTITY_INVALID',
    });
  }

  try {
    const user = await User.findOne({ id: claims.id })
      .select('id email role isActive verificationStatus');
    if (!user || user.isActive === false || !VALID_ROLES.has(user.role)) {
      return res.status(401).json({
        message: 'Not authorized, account is unavailable.',
        code: 'AUTH_ACCOUNT_UNAVAILABLE',
      });
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    };
    return next();
  } catch (error) {
    console.error('Authenticated account lookup failed:', error.name || 'UnknownError', error.code || 'unknown');
    return res.status(503).json({
      message: 'Authentication is temporarily unavailable.',
      code: 'AUTH_LOOKUP_UNAVAILABLE',
    });
  }
};

const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      message: 'Admin access only.',
      code: 'FORBIDDEN_ADMIN_ONLY',
    });
  }
  return next();
};

const approvedMechanicOnly = async (req, res, next) => {
  if (!req.user || req.user.role !== 'MECHANIC') {
    return res.status(403).json({
      message: 'Mechanic access only.',
      code: 'FORBIDDEN_MECHANIC_ONLY',
    });
  }

  try {
    const user = await User.findOne({ id: req.user.id })
      .select('id role isActive verificationStatus');
    if (!user || user.isActive === false) {
      return res.status(403).json({
        message: 'This mechanic account is not active.',
        code: 'MECHANIC_INACTIVE',
      });
    }
    if (user.verificationStatus !== 'APPROVED') {
      return res.status(403).json({
        message: 'Admin approval is required before accepting service requests.',
        code: 'MECHANIC_NOT_APPROVED',
      });
    }
    return next();
  } catch (error) {
    console.error('Mechanic approval check failed:', error.name || 'UnknownError');
    return res.status(503).json({
      message: 'Mechanic approval could not be verified.',
      code: 'MECHANIC_LOOKUP_UNAVAILABLE',
    });
  }
};

module.exports = {
  protect,
  adminOnly,
  approvedMechanicOnly,
  JWT_SECRET,
};
