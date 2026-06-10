require('dotenv').config();
const axios = require('axios');

const PROSPEO_API_KEY = process.env.PROSPEO_API_KEY;
const BREVO_API_KEY = process.env.BREVO_API_KEY;
const SENDER_EMAIL = process.env.SENDER_EMAIL;
const SENDER_NAME = process.env.SENDER_NAME;

// STAGE 1: Find similar companies
async function findSimilarCompanies(domain) {
  console.log(`\n🔍 Stage 1: Finding companies similar to ${domain}...`);
  try {
    const response = await axios.post('https://api.prospeo.io/search-company',
      { page: 1, filters: { company: { websites: { include: [domain] } } } },
      { headers: { 'X-KEY': PROSPEO_API_KEY, 'Content-Type': 'application/json' } }
    );
    const results = response.data.results || [];
    const industry = results[0]?.company?.industry;
    console.log(`✅ Found industry: ${industry}`);
    return [domain];
  } catch (error) {
    console.log('Stage 1 - using seed domain');
    return [domain];
  }
}

// STAGE 2: Find decision makers
async function findDecisionMakers(domain) {
  console.log(`\n👤 Stage 2: Finding decision makers at ${domain}...`);
  try {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const response = await axios.post('https://api.prospeo.io/search-person',
      {
        page: 1,
        filters: {
          company: { websites: { include: [domain] } },
          person_seniority: { include: ['C-Suite', 'Director'] }
        }
      },
      { headers: { 'X-KEY': PROSPEO_API_KEY, 'Content-Type': 'application/json' } }
    );
    const results = response.data.results || [];
    console.log(`✅ Found ${results.length} people at ${domain}`);
    return results.slice(0, 3).map(r => ({
      person_id: r.person?.person_id,
      name: `${r.person?.first_name || ''} ${r.person?.last_name || ''}`.trim() || 'there',
      domain: domain
    }));
  } catch (error) {
    console.error(`Stage 2 error:`, error.response?.data || error.message);
    return [];
  }
}

// STAGE 3: Get email from person_id
async function getEmail(person) {
  console.log(`\n📨 Stage 3: Getting email for ${person.name}...`);
  try {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const response = await axios.post('https://api.prospeo.io/enrich-person',
      { data: { person_id: person.person_id } },
      { headers: { 'X-KEY': PROSPEO_API_KEY, 'Content-Type': 'application/json' } }
    );
    const email = response.data.person?.email?.email;
    if (email) {
      console.log(`✅ Got email: ${email}`);
      return { ...person, email };
    }
    console.log(`⚠️ No email found for ${person.name}`);
    return null;
  } catch (error) {
    console.error(`Stage 3 error:`, error.response?.data || error.message);
    return null;
  }
}

// STAGE 4: Send email via Brevo
async function sendEmail(contact) {
  console.log(`\n📧 Stage 4: Sending email to ${contact.email}...`);
  try {
    await axios.post('https://api.brevo.com/v3/smtp/email', {
      sender: { name: SENDER_NAME, email: SENDER_EMAIL },
      to: [{ email: contact.email, name: contact.name }],
      subject: `Quick question about ${contact.domain}`,
      htmlContent: `
        <p>Hi ${contact.name},</p>
        <p>I came across ${contact.domain} and was impressed by your work.</p>
        <p>I am Abhi, a full-stack developer skilled in Next.js, Node.js and MongoDB.</p>
        <p>Would you be open to a quick 10-minute chat?</p>
        <br/>
        <p>Best regards,<br/>${SENDER_NAME}</p>
      `
    }, {
      headers: { 'api-key': BREVO_API_KEY }
    });
    console.log(`✅ Email sent to ${contact.email}`);
    return true;
  } catch (error) {
    console.error(`Email error:`, error.response?.data || error.message);
    return false;
  }
}

// MAIN PIPELINE
async function runPipeline(seedDomain) {
  console.log(`\n🚀 Starting pipeline for: ${seedDomain}`);
  console.log('='.repeat(50));

  const companies = await findSimilarCompanies(seedDomain);
  console.log('Domains:', companies);

  let allPeople = [];
  for (const domain of companies) {
    const people = await findDecisionMakers(domain);
    allPeople = allPeople.concat(people);
  }

  if (allPeople.length === 0) {
    console.log('❌ No people found.');
    return;
  }

  let allContacts = [];
  for (const person of allPeople) {
    const contact = await getEmail(person);
    if (contact) allContacts.push(contact);
  }

  if (allContacts.length === 0) {
    console.log('❌ No emails found.');
    return;
  }

  console.log('\n⚠️  SAFETY CHECKPOINT');
  console.log('='.repeat(50));
  console.log(`Ready to send to ${allContacts.length} contacts:`);
  allContacts.forEach(c => console.log(`  - ${c.name} (${c.email})`));
  console.log('\nSending in 5 seconds... Ctrl+C to cancel!');
  await new Promise(resolve => setTimeout(resolve, 5000));

  for (const contact of allContacts) {
    await sendEmail(contact);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log('\n✅ Pipeline complete!');
}

const domain = process.argv[2];
if (!domain) {
  console.log('Usage: node index.js <domain>');
  console.log('Example: node index.js stripe.com');
  process.exit(1);
}

runPipeline(domain);