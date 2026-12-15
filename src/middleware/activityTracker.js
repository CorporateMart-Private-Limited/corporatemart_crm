const { logActivity } = require('../lib/activityLogger');

function inferModuleAndAction(method, urlPath, body = {}) {
  const cleanPath = String(urlPath || '').split('?')[0];
  const segments = cleanPath.split('/').filter(Boolean); // e.g. ['api', 'deals', '<id>', 'verify-accounts']
  const resource = (segments[1] || 'system').toUpperCase();
  const subAction = (segments[3] || segments[2] || '').toLowerCase();

  let module = resource;
  if (resource === 'AUTH') module = 'AUTH';
  else if (resource === 'LEADS') module = 'LMS';
  else if (resource === 'DEALS') module = 'DEALS';
  else if (resource === 'USERS') module = 'USERS';
  else if (resource === 'DOCUMENTS') module = 'DOCUMENTS';

  let action = `${method.toUpperCase()}_${module}`;
  let details = `${method.toUpperCase()} ${cleanPath}`;

  if (module === 'LMS') {
    if (method === 'POST' && cleanPath.endsWith('/follow-ups')) {
      action = 'ADD_FOLLOWUP';
      details = `Added follow-up${body.status ? ` (${body.status})` : ''} on lead`;
    } else if (method === 'POST' && cleanPath.endsWith('/reassign')) {
      action = 'REASSIGN_LEAD';
      details = `Reassigned lead${body.bdmName1 ? ` to ${body.bdmName1}` : ''}`;
    } else if (method === 'POST') {
      action = 'CREATE_LEAD';
      details = `Created lead${body.companyName ? `: ${body.companyName}` : ''}`;
    } else if (method === 'PUT' || method === 'PATCH') {
      action = 'UPDATE_LEAD';
      const changed = Object.keys(body || {}).filter((k) => body[k] !== undefined).slice(0, 5).join(', ');
      details = `Updated lead${changed ? ` (${changed})` : ''}`;
    } else if (method === 'DELETE') {
      action = 'DELETE_LEAD';
      details = 'Deleted lead';
    }
  } else if (module === 'DEALS') {
    if (subAction.includes('count-in-last-month')) {
      action = 'COUNT_IN_LAST_MONTH';
      details = `Moved deal & Tranche 1 to last month (${body.targetDate || ''})`;
    } else if (subAction.includes('verify-accounts') || subAction.includes('accounts-verify')) {
      action = 'VERIFY_ACCOUNTS';
      details = 'Verified Accounts payment for deal';
    } else if (subAction.includes('reject-accounts')) {
      action = 'REJECT_ACCOUNTS';
      details = `Rejected deal at Accounts${body.remarks ? `: ${body.remarks}` : ''}`;
    } else if (subAction.includes('verify-legal') || subAction.includes('legal-verify')) {
      action = 'VERIFY_LEGAL';
      details = 'Verified Legal compliance for deal';
    } else if (subAction.includes('reject-legal')) {
      action = 'REJECT_LEGAL';
      details = `Rejected deal at Legal${body.remarks ? `: ${body.remarks}` : ''}`;
    } else if (cleanPath.includes('/services/')) {
      action = body.status === 'COMPLETED' ? 'COMPLETE_SERVICE' : 'UPDATE_SERVICE';
      details = `Updated deal service${body.status ? ` (status: ${body.status})` : ''}`;
    } else if (subAction.includes('collect-balance') || cleanPath.includes('/payments')) {
      action = 'RECORD_PAYMENT';
      details = `Recorded/updated payment${body.amount ? ` (₹${body.amount})` : ''}`;
    } else if (method === 'POST') {
      action = 'CREATE_DEAL';
      details = `Created deal${body.companyName ? ` for ${body.companyName}` : ''}`;
    } else if (method === 'DELETE') {
      action = 'DELETE_DEAL';
      details = 'Deleted deal';
    } else {
      action = 'UPDATE_DEAL';
      details = `Updated deal (${subAction || 'details'})`;
    }
  } else if (module === 'USERS') {
    if (cleanPath.endsWith('/password')) {
      action = 'CHANGE_PASSWORD';
      details = 'Changed employee password';
    } else if (cleanPath.endsWith('/target')) {
      action = 'UPDATE_TARGET';
      details = `Updated sales target${body.salesTarget ? ` to ₹${body.salesTarget}` : ''}`;
    } else if (method === 'POST') {
      action = 'CREATE_USER';
      details = `Created employee${body.fullName ? `: ${body.fullName}` : ''}`;
    } else if (method === 'PUT' || method === 'PATCH') {
      action = 'UPDATE_USER';
      details = `Updated employee${body.fullName ? `: ${body.fullName}` : ''}`;
    } else if (method === 'DELETE') {
      action = 'DELETE_USER';
      details = 'Removed employee';
    }
  } else if (module === 'DOCUMENTS') {
    if (method === 'POST') {
      action = 'UPLOAD_DOCUMENT';
      details = `Uploaded document${body.documentType ? ` (${body.documentType})` : ''}`;
    } else if (method === 'DELETE') {
      action = 'DELETE_DOCUMENT';
      details = 'Deleted document';
    }
  }

  const targetId = segments[2] && segments[2].length >= 8 ? segments[2] : null;
  return { module, action, details, targetId };
}

function activityTrackerMiddleware(req, res, next) {
  const method = (req.method || '').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return next();
  }

  const cleanPath = String(req.originalUrl || req.url || '').split('?')[0];
  // Auth login is logged explicitly in auth.js (with user details & failed attempt support)
  if (cleanPath === '/api/auth/login') {
    return next();
  }

  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 400 && req.user) {
      const { module, action, details, targetId } = inferModuleAndAction(method, cleanPath, req.body);
      logActivity({
        req,
        user: req.user,
        action,
        module,
        details,
        targetId,
      });
    }
  });

  return next();
}

module.exports = activityTrackerMiddleware;
