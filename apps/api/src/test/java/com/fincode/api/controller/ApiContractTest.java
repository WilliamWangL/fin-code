package com.fincode.api.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fincode.api.TestcontainersConfiguration;
import com.fincode.api.application.service.ApiKeyService;
import com.fincode.api.client.BankDirectoryLookupClient;
import com.fincode.api.domain.enums.IdentifierType;
import com.fincode.api.domain.enums.InstitutionType;
import com.fincode.api.domain.enums.Plan;
import com.fincode.api.domain.model.ApiKey;
import com.fincode.api.domain.model.BankBinDirectory;
import com.fincode.api.domain.model.BankBlzDirectory;
import com.fincode.api.domain.model.BankBranch;
import com.fincode.api.domain.model.BankIdentifier;
import com.fincode.api.domain.model.BankRoutingDirectory;
import com.fincode.api.domain.model.BankSwiftCodeDirectory;
import com.fincode.api.domain.model.Country;
import com.fincode.api.domain.model.FinancialInstitution;
import com.fincode.api.domain.model.IbanBankCodeMap;
import com.fincode.api.domain.model.IbanCountryFormat;
import com.fincode.api.domain.repository.ApiKeyRepository;
import com.fincode.api.domain.repository.BankBinDirectoryRepository;
import com.fincode.api.domain.repository.BankBlzDirectoryRepository;
import com.fincode.api.domain.repository.BankBranchRepository;
import com.fincode.api.domain.repository.BankIdentifierRepository;
import com.fincode.api.domain.repository.BankRoutingDirectoryRepository;
import com.fincode.api.domain.repository.BankSwiftCodeDirectoryRepository;
import com.fincode.api.domain.repository.CountryRepository;
import com.fincode.api.domain.repository.FinancialInstitutionRepository;
import com.fincode.api.domain.repository.IbanBankCodeMapRepository;
import com.fincode.api.domain.repository.IbanCountryFormatRepository;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * End-to-end contract tests over the real filter chain (spec §24-§29):
 * authentication, rate limiting, quota, the unified response envelope and the
 * happy/unhappy paths of every V1 endpoint family.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ApiContractTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CountryRepository countryRepository;

    @Autowired
    private IbanCountryFormatRepository ibanCountryFormatRepository;

    @Autowired
    private FinancialInstitutionRepository institutionRepository;

    @Autowired
    private BankIdentifierRepository identifierRepository;

    @Autowired
    private BankSwiftCodeDirectoryRepository swiftDirectoryRepository;

    @Autowired
    private BankBlzDirectoryRepository blzDirectoryRepository;

    /** External directory enrichment is mocked so tests never call real providers. */
    @MockitoBean
    private BankDirectoryLookupClient directoryLookupClient;

    @Autowired
    private BankRoutingDirectoryRepository routingDirectoryRepository;

    @Autowired
    private BankBinDirectoryRepository binDirectoryRepository;

    @Autowired
    private IbanBankCodeMapRepository ibanBankCodeMapRepository;

    @Autowired
    private BankBranchRepository branchRepository;

    @Autowired
    private ApiKeyRepository apiKeyRepository;

    @Autowired
    private ApiKeyService apiKeyService;

    @Autowired
    private StringRedisTemplate redis;

    private String enterpriseKey;
    private String freeKey;
    private String quotaKey;
    private Long icbcId;

    @BeforeAll
    void seedData() {
        Country cn = saveCountry("CN", "CHN", "China", false);
        Country de = saveCountry("DE", "DEU", "Germany", true);
        Country us = saveCountry("US", "USA", "United States", false);
        Country gb = saveCountry("GB", "GBR", "United Kingdom", false);
        Country au = saveCountry("AU", "AUS", "Australia", false);
        Country india = saveCountry("IN", "IND", "India", false);

        // V14 seeds the reference rows already; upsert so the fixture stays
        // independent of whether migrations or tests inserted them first.
        IbanCountryFormat format = ibanCountryFormatRepository.findByCountryCodeAndVersion("DE", "1")
                .orElseGet(IbanCountryFormat::new);
        format.setCountryCode("DE");
        format.setIbanLength(22);
        format.setBbanLength(18);
        format.setStructure("DEkk BBBB BBBB BBBB BBBB BB");
        format.setBankIdentifierPosition("5-8");
        format.setAccountNumberPosition("13-10");
        format.setExample("DE89370400440532013000");
        ibanCountryFormatRepository.save(format);

        FinancialInstitution icbc = saveInstitution("Industrial and Commercial Bank of China Limited",
                "Industrial and Commercial Bank of China", "中国工商银行股份有限公司", "ICBC", cn, "https://www.icbc.com.cn");
        FinancialInstitution deutsche = saveInstitution("Deutsche Bank AG", "Deutsche Bank", null, "DB", de, "https://www.db.com");
        FinancialInstitution jpmorgan = saveInstitution("JPMorgan Chase Bank, N.A.", "JPMorgan Chase Bank, N.A.",
                null, "JPMorgan Chase", us, "https://www.jpmorganchase.com");
        FinancialInstitution barclays = saveInstitution("Barclays Bank UK PLC", "Barclays Bank UK PLC",
                null, "Barclays", gb, "https://www.barclays.co.uk");
        FinancialInstitution commbank = saveInstitution("Commonwealth Bank of Australia",
                "Commonwealth Bank of Australia", null, "CommBank", au, "https://www.commbank.com.au");
        commbank.setSlug("commonwealth-bank");
        institutionRepository.save(commbank);
        FinancialInstitution sbi = saveInstitution("State Bank of India", "State Bank of India",
                null, "SBI", india, "https://www.sbi.co.in");

        icbc.setSlug("icbc");
        institutionRepository.save(icbc);

        BankBranch branch = new BankBranch();
        branch.setInstitutionId(icbc.getId());
        branch.setBranchName("中国工商银行北京分行");
        branch.setBranchNameEn("Beijing Branch");
        branch.setCity("Beijing");
        branch.setState("Beijing");
        branch = branchRepository.save(branch);

        BankBranch bsbBranch = new BankBranch();
        bsbBranch.setInstitutionId(commbank.getId());
        bsbBranch.setBranchName("48 Martin Place Sydney");
        bsbBranch.setCity("Sydney");
        bsbBranch.setState("NSW");
        bsbBranch = branchRepository.save(bsbBranch);

        BankBranch shanghaiBranch = new BankBranch();
        shanghaiBranch.setInstitutionId(icbc.getId());
        shanghaiBranch.setBranchName("中国工商银行上海分行");
        shanghaiBranch.setBranchNameEn("Shanghai Branch");
        shanghaiBranch.setCity("Shanghai");
        shanghaiBranch.setState("Shanghai");
        branchRepository.save(shanghaiBranch);

        BankBranch ifscBranch = new BankBranch();
        ifscBranch.setInstitutionId(sbi.getId());
        ifscBranch.setBranchName("HAJIGANJ");
        ifscBranch.setCity("PATNA");
        ifscBranch.setState("BIHAR");
        ifscBranch.setMicr("800002019");
        ifscBranch = branchRepository.save(ifscBranch);

        saveIdentifier(icbc.getId(), branch.getId(), IdentifierType.SWIFT, "ICBKCNBJ", cn);
        saveIdentifier(icbc.getId(), null, IdentifierType.CNAPS, "102100099996", cn);
        saveIdentifier(deutsche.getId(), null, IdentifierType.SWIFT, "DEUTDEFF", de);
        saveIdentifier(jpmorgan.getId(), null, IdentifierType.ABA_ROUTING, "021000021", us);
        saveIdentifier(barclays.getId(), null, IdentifierType.SORT_CODE, "200000", gb);
        saveIdentifier(commbank.getId(), bsbBranch.getId(), IdentifierType.BSB, "062001", au);
        saveIdentifier(sbi.getId(), ifscBranch.getId(), IdentifierType.IFSC, "SBIN0001234", india);

        saveSwiftDirectoryRow("ICBKCNBJ", "Industrial and Commercial Bank of China", "Beijing", "CN");
        saveIbanBankCodeMap("DE", "20070000", "DEUTDEHH");
        saveSwiftDirectoryRow("DEUTDEHH", "DEUTSCHE BANK AG", "Hamburg", "DE");
        saveBlzDirectoryRow("37040044", "Commerzbank", "Köln", "50667", "COBADEFFXXX", "DE");
        saveRoutingDirectoryRow("021000021", "JPMorgan Chase Bank, N.A.", "New York", "NY");
        saveBinDirectoryRow("424242", "Visa", "debit", "basic,classic", "Test Issuer Bank",
                "United States", "US");

        icbcId = icbc.getId();
        enterpriseKey = apiKeyService.create("contract-enterprise", Plan.ENTERPRISE).rawKey();
        freeKey = apiKeyService.create("contract-free", Plan.FREE).rawKey();
        quotaKey = apiKeyService.create("contract-quota", Plan.FREE).rawKey();
    }

    // ── Authentication ──────────────────────────────────────────────────────

    @Test
    void missingAuthorizationReturns401Envelope() throws Exception {
        mockMvc.perform(get("/v1/countries"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().exists("X-Request-Id"))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.error.message").isNotEmpty())
                .andExpect(jsonPath("$.error.request_id", startsWith("req_")));
    }

    @Test
    void invalidKeyReturns401() throws Exception {
        mockMvc.perform(get("/v1/countries").header(HttpHeaders.AUTHORIZATION, "Bearer sk_not-a-real-key"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void clientSuppliedRequestIdIsEchoed() throws Exception {
        mockMvc.perform(get("/v1/countries")
                        .header("X-Request-Id", "req_test1234abcd")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", "req_test1234abcd"))
                .andExpect(jsonPath("$.meta.request_id").value("req_test1234abcd"));
    }

    // ── IBAN ────────────────────────────────────────────────────────────────

    @Test
    void ibanValidationSucceeds() throws Exception {
        mockMvc.perform(get("/v1/iban/validate")
                        .param("iban", "DE89 3704 0044 0532 0130 00")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.iban").value("DE89370400440532013000"))
                .andExpect(jsonPath("$.data.country").value("DE"))
                .andExpect(jsonPath("$.data.check_digits").value("89"))
                .andExpect(jsonPath("$.data.bank_code").value("37040044"))
                .andExpect(jsonPath("$.data.account_number").value("0532013000"))
                .andExpect(jsonPath("$.data.length").value(22))
                .andExpect(jsonPath("$.data.expected_length").value(22))
                .andExpect(jsonPath("$.data.checks.charset").value(true))
                .andExpect(jsonPath("$.data.checks.checksum").value(true))
                .andExpect(jsonPath("$.data.checks.structure").value(true))
                .andExpect(jsonPath("$.meta.request_id", startsWith("req_")));
    }

    @Test
    void ibanValidationAcceptsEmiratesIbanFromReport() throws Exception {
        mockMvc.perform(get("/v1/iban/validate")
                        .param("iban", "AE810260001025797740102")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.country").value("AE"))
                .andExpect(jsonPath("$.data.bank_code").value("026"))
                .andExpect(jsonPath("$.data.account_number").value("0001025797740102"))
                .andExpect(jsonPath("$.data.length").value(23));
    }

    @Test
    void ibanValidationCoversNewRegistryCountries() throws Exception {
        mockMvc.perform(get("/v1/iban/validate")
                        .param("iban", "AD1400080001001234567890")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.country").value("AD"))
                .andExpect(jsonPath("$.data.check_digits").value("14"))
                .andExpect(jsonPath("$.data.bank_code").value("0008"))
                .andExpect(jsonPath("$.data.account_number").value("001234567890"))
                .andExpect(jsonPath("$.data.length").value(24))
                .andExpect(jsonPath("$.data.expected_length").value(24))
                .andExpect(jsonPath("$.data.checks.charset").value(true))
                .andExpect(jsonPath("$.data.checks.checksum").value(true))
                .andExpect(jsonPath("$.data.checks.structure").value(true));
    }

    @Test
    void ibanValidationRejectsBadChecksum() throws Exception {
        mockMvc.perform(get("/v1/iban/validate")
                        .param("iban", "DE89370400440532013001")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_IBAN"));
    }

    @Test
    void ibanValidationRejectsUnsupportedCountry() throws Exception {
        mockMvc.perform(get("/v1/iban/validate")
                        .param("iban", "US12345678901234567")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("IBAN_UNSUPPORTED_COUNTRY"));
    }

    @Test
    void ibanValidationRequiresParameter() throws Exception {
        mockMvc.perform(get("/v1/iban/validate").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("MISSING_PARAMETER"));
    }

    @Test
    void ibanLookupResolvesBankFromLocalMapAndDirectory() throws Exception {
        mockMvc.perform(get("/v1/iban/DE16200700000532013000")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.iban").value("DE16200700000532013000"))
                .andExpect(jsonPath("$.data.country").value("DE"))
                .andExpect(jsonPath("$.data.bank_code").value("20070000"))
                .andExpect(jsonPath("$.data.account_number").value("0532013000"))
                .andExpect(jsonPath("$.data.bank.swift_code").value("DEUTDEHH"))
                .andExpect(jsonPath("$.data.bank.bank.name_en").value("DEUTSCHE BANK AG"))
                .andExpect(jsonPath("$.data.bank.bank.country").value("DE"))
                .andExpect(jsonPath("$.data.bank.status").value("ACTIVE"));

        // Seeded locally: both the map and the directory serve the lookup without any provider.
        assertThat(ibanBankCodeMapRepository.findByCountryCodeAndBankCode("DE", "20070000")).isPresent();
        assertThat(swiftDirectoryRepository.findBySwiftCode("DEUTDEHH")).isPresent();
    }

    @Test
    void ibanLookupFallsBackToExternalProviderAndPersistsMap() throws Exception {
        Mockito.when(directoryLookupClient.lookupIbanApiNinjas("DE44500105175407324931"))
                .thenReturn(Optional.of(new BankDirectoryLookupClient.IbanEnrichment(
                        "DE44500105175407324931", true, "DE", "50010517",
                        "INGDDEFFXXX", "ING-DiBa", "THEODOR-HEUSS-ALLEE 2, FRANKFURT AM MAIN", "5407324931")));

        mockMvc.perform(get("/v1/iban/DE44500105175407324931")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.bank_code").value("50010517"))
                .andExpect(jsonPath("$.data.bank.swift_code").value("INGDDEFFXXX"))
                .andExpect(jsonPath("$.data.bank.bank.name_en").value("ING-DiBa"));

        // The map and the directory row are persisted, so the next IBAN at this
        // bank resolves locally without any provider call.
        assertThat(ibanBankCodeMapRepository.findByCountryCodeAndBankCode("DE", "50010517"))
                .hasValueSatisfying(row -> assertThat(row.getSwiftCode()).isEqualTo("INGDDEFFXXX"));
        assertThat(swiftDirectoryRepository.findBySwiftCode("INGDDEFFXXX")).isPresent();
    }

    @Test
    void ibanLookupWithUnknownBankStillReturnsValidIban() throws Exception {
        Mockito.when(directoryLookupClient.lookupIbanApiNinjas("DE33370400449999999999"))
                .thenReturn(Optional.empty());

        mockMvc.perform(get("/v1/iban/DE33370400449999999999")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.valid").value(true))
                .andExpect(jsonPath("$.data.bank_code").value("37040044"))
                // non_null serialization: an unknown bank is omitted from the payload.
                .andExpect(jsonPath("$.data.bank").doesNotExist());
    }

    @Test
    void ibanLookupRejectsInvalidFormat() throws Exception {
        mockMvc.perform(get("/v1/iban/12345")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_IBAN"));
    }

    // ── Typed identifiers ───────────────────────────────────────────────────

    @Test
    void swiftLookupResolvesInstitution() throws Exception {
        mockMvc.perform(get("/v1/swift/ICBKCNBJ").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.swift_code").value("ICBKCNBJ"))
                .andExpect(jsonPath("$.data.bic").value("ICBKCNBJ"))
                .andExpect(jsonPath("$.data.format.institution_code").value("ICBK"))
                .andExpect(jsonPath("$.data.format.country_code").value("CN"))
                .andExpect(jsonPath("$.data.format.location_code").value("BJ"))
                .andExpect(jsonPath("$.data.bank.name_en").value("Industrial and Commercial Bank of China"))
                .andExpect(jsonPath("$.data.bank.country").value("CN"))
                .andExpect(jsonPath("$.data.city").value("Beijing"))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));
    }

    @Test
    void swiftLookupRejectsInvalidCode() throws Exception {
        mockMvc.perform(get("/v1/swift/ICBKCNB").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_SWIFT"));
    }

    @Test
    void swiftLookupReturnsNotFoundForUnknownCode() throws Exception {
        Mockito.when(directoryLookupClient.lookupWise("AAAAAA1B")).thenReturn(Optional.empty());
        Mockito.when(directoryLookupClient.lookupApiNinjas("AAAAAA1B")).thenReturn(Optional.empty());
        mockMvc.perform(get("/v1/swift/AAAAAA1B").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void swiftLookupFallsBackToExternalDirectoryAndPersists() throws Exception {
        BankSwiftCodeDirectory external = new BankSwiftCodeDirectory();
        external.setSwiftCode("DEUTDEFF");
        external.setBankName("Deutsche Bank AG");
        external.setCity("Frankfurt am Main");
        external.setCountryCode("DE");
        Mockito.when(directoryLookupClient.lookupWise("DEUTDEFF")).thenReturn(Optional.of(external));

        mockMvc.perform(get("/v1/swift/DEUTDEFF").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.swift_code").value("DEUTDEFF"))
                .andExpect(jsonPath("$.data.bank.name_en").value("Deutsche Bank AG"))
                .andExpect(jsonPath("$.data.bank.country").value("DE"));

        // The hit is persisted, so the directory serves the next lookup itself.
        assertThat(swiftDirectoryRepository.findBySwiftCode("DEUTDEFF")).isPresent();
    }

    @Test
    void routingLookupFallsBackToExternalDirectoryAndPersists() throws Exception {
        BankRoutingDirectory external = new BankRoutingDirectory();
        external.setRoutingNumber("111000012");
        external.setBankName("BANK OF AMERICA, N.A.");
        external.setCity("Henrico");
        external.setState("VA");
        external.setZipCode("23228");
        external.setAchSupported(true);
        external.setFedwireSupported(true);
        external.setChecksumValid(true);
        Mockito.when(directoryLookupClient.lookupRoutingApiNinjas("111000012")).thenReturn(Optional.of(external));

        mockMvc.perform(get("/v1/routing/111000012").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.routing_number").value("111000012"))
                .andExpect(jsonPath("$.data.checksum_valid").value(true))
                .andExpect(jsonPath("$.data.bank.name_en").value("BANK OF AMERICA, N.A."));

        // The hit is persisted, so the directory serves the next lookup itself.
        assertThat(routingDirectoryRepository.findByRoutingNumber("111000012")).isPresent();
    }

    @Test
    void binLookupResolvesFromLocalDirectory() throws Exception {
        mockMvc.perform(get("/v1/bin/424242").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bin").value("424242"))
                .andExpect(jsonPath("$.data.brand").value("Visa"))
                .andExpect(jsonPath("$.data.type").value("debit"))
                .andExpect(jsonPath("$.data.categories[0]").value("basic"))
                .andExpect(jsonPath("$.data.categories[1]").value("classic"))
                .andExpect(jsonPath("$.data.issuer").value("Test Issuer Bank"))
                .andExpect(jsonPath("$.data.country").value("United States"))
                .andExpect(jsonPath("$.data.country_iso2").value("US"))
                .andExpect(jsonPath("$.data.is_eu").value(false))
                .andExpect(jsonPath("$.data.is_eea").value(false))
                .andExpect(jsonPath("$.data.is_sepa").value(false))
                .andExpect(jsonPath("$.data.is_valid").value(true));
    }

    @Test
    void binLookupRejectsInvalidFormat() throws Exception {
        mockMvc.perform(get("/v1/bin/40531").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_BIN"));
        mockMvc.perform(get("/v1/bin/405316123").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_BIN"));
    }

    @Test
    void binLookupReturnsNotFoundForUnknownBin() throws Exception {
        Mockito.when(directoryLookupClient.lookupBinApiNinjas("999999")).thenReturn(Optional.empty());
        mockMvc.perform(get("/v1/bin/999999").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void binLookupFallsBackToExternalDirectoryAndPersists() throws Exception {
        BankBinDirectory external = new BankBinDirectory();
        external.setBin("405316");
        external.setBrand("Visa");
        external.setType("credit");
        external.setCategories("basic");
        external.setIssuer("Jpmorgan Chase Bank N.A.");
        external.setCountry("United States");
        external.setCountryIso2("US");
        external.setEu(false);
        external.setEea(false);
        external.setSepa(false);
        external.setValid(true);
        Mockito.when(directoryLookupClient.lookupBinApiNinjas("405316")).thenReturn(Optional.of(external));

        mockMvc.perform(get("/v1/bin/405316").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bin").value("405316"))
                .andExpect(jsonPath("$.data.brand").value("Visa"))
                .andExpect(jsonPath("$.data.type").value("credit"))
                .andExpect(jsonPath("$.data.categories[0]").value("basic"))
                .andExpect(jsonPath("$.data.issuer").value("Jpmorgan Chase Bank N.A."))
                .andExpect(jsonPath("$.data.country_iso2").value("US"))
                .andExpect(jsonPath("$.data.is_valid").value(true));

        // The hit is persisted, so the directory serves the next lookup itself.
        assertThat(binDirectoryRepository.findByBin("405316")).isPresent();
    }

    @Test
    void sortCodeLookupFallsBackToExternalProviderAndPersists() throws Exception {
        Mockito.when(directoryLookupClient.lookupSortCodeApiNinjas("209999")).thenReturn(Optional.of(
                new BankDirectoryLookupClient.SortCodeEnrichment("209999", "Barclays Bank UK PLC",
                        "Head Office Collection Account", "1 Churchill Place", "London", "E14 5HP", "GB",
                        "0345 734 5345", "BUKBGB22", true, true, true, true)));

        mockMvc.perform(get("/v1/sort-code/20-99-99").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sort_code").value("209999"))
                .andExpect(jsonPath("$.data.formatted").value("20-99-99"))
                .andExpect(jsonPath("$.data.bank.name_en").value("Barclays Bank UK PLC"))
                .andExpect(jsonPath("$.data.bank.short_name").value("Barclays"))
                .andExpect(jsonPath("$.data.city").value("London"))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.source.name").value("api-ninjas.com"));

        // The hit lives in the relational directory, not in a provider cache.
        BankIdentifier stored = identifierRepository
                .findByIdentifierTypeAndIdentifierValue(IdentifierType.SORT_CODE, "209999")
                .orElseThrow();
        assertThat(stored.getBranchId()).isNotNull();
        assertThat(branchRepository.findById(stored.getBranchId())).get()
                .extracting(BankBranch::getBranchName, BankBranch::getCity)
                .containsExactly("Head Office Collection Account", "London");
        // The imported GB institution is reused instead of duplicated.
        assertThat(institutionRepository.findAll().stream()
                .filter(row -> "Barclays Bank UK PLC".equalsIgnoreCase(row.getNameEn()))
                .count()).isEqualTo(1);

        // The next identical lookup is served locally: no further provider call.
        Mockito.clearInvocations(directoryLookupClient);
        mockMvc.perform(get("/v1/sort-code/209999").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sort_code").value("209999"));
        Mockito.verifyNoInteractions(directoryLookupClient);
    }

    @Test
    void anonymousDirectoryLookupsArePublicAndIpRateLimited() throws Exception {
        // The website tools call these endpoints without an API key.
        mockMvc.perform(get("/v1/swift/ICBKCNBJ"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.swift_code").value("ICBKCNBJ"));
        mockMvc.perform(get("/v1/routing/021000021"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.routing_number").value("021000021"));
        mockMvc.perform(get("/v1/bin/424242"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bin").value("424242"));
        mockMvc.perform(get("/v1/iban/DE16200700000532013000"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bank.swift_code").value("DEUTDEHH"));
        mockMvc.perform(get("/v1/sort-code/20-00-00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sort_code").value("200000"));
        mockMvc.perform(get("/v1/bsb/062-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bsb").value("062001"));
        mockMvc.perform(get("/v1/cnaps/102100099996"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.cnaps").value("102100099996"));
        mockMvc.perform(get("/v1/ifsc/SBIN0001234"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ifsc").value("SBIN0001234"));
        mockMvc.perform(get("/v1/blz/37040044"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.blz").value("37040044"));

        // The anonymous bucket is 10 lookups per minute per IP; this test
        // exhausts it, so it must stay the only anonymous caller in the suite.
        for (int i = 0; i < 1; i++) {
            mockMvc.perform(get("/v1/swift/ICBKCNBJ"))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(get("/v1/swift/ICBKCNBJ"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("RATE_LIMITED"));
    }

    @Test
    void blzLookupReturnsBundesbankDirectoryRow() throws Exception {
        mockMvc.perform(get("/v1/blz/37040044").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.blz").value("37040044"))
                .andExpect(jsonPath("$.data.bank.name_en").value("Commerzbank"))
                .andExpect(jsonPath("$.data.bank.country").value("DE"))
                .andExpect(jsonPath("$.data.city").value("Köln"))
                .andExpect(jsonPath("$.data.postal_code").value("50667"))
                .andExpect(jsonPath("$.data.bic").value("COBADEFFXXX"))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));
    }

    @Test
    void blzLookupValidatesFormatAndPresence() throws Exception {
        mockMvc.perform(get("/v1/blz/12345").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_BLZ"));
        mockMvc.perform(get("/v1/blz/99999999").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void routingLookupValidatesChecksum() throws Exception {
        mockMvc.perform(get("/v1/routing/021000021").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.routing_number").value("021000021"))
                .andExpect(jsonPath("$.data.checksum_valid").value(true))
                .andExpect(jsonPath("$.data.bank.name_en").value("JPMorgan Chase Bank, N.A."));

        mockMvc.perform(get("/v1/routing/123456789").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("INVALID_ROUTING"));
    }

    @Test
    void sortCodeAndBsbLookupsFormatValues() throws Exception {
        mockMvc.perform(get("/v1/sort-code/20-00-00").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sort_code").value("200000"))
                .andExpect(jsonPath("$.data.formatted").value("20-00-00"))
                .andExpect(jsonPath("$.data.bank.short_name").value("Barclays"));

        mockMvc.perform(get("/v1/bsb/062-001").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bsb").value("062001"))
                .andExpect(jsonPath("$.data.formatted").value("062-001"))
                .andExpect(jsonPath("$.data.bank.short_name").value("CommBank"))
                .andExpect(jsonPath("$.data.branch").value("48 Martin Place Sydney"))
                .andExpect(jsonPath("$.data.city").value("Sydney"))
                .andExpect(jsonPath("$.data.state").value("NSW"));
    }

    @Test
    void ifscAndCnapsLookupsResolve() throws Exception {
        mockMvc.perform(get("/v1/ifsc/SBIN0001234").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ifsc").value("SBIN0001234"))
                .andExpect(jsonPath("$.data.bank.short_name").value("SBI"))
                .andExpect(jsonPath("$.data.branch").value("HAJIGANJ"))
                .andExpect(jsonPath("$.data.city").value("PATNA"))
                .andExpect(jsonPath("$.data.micr").value("800002019"));

        String cnapsBody = mockMvc.perform(get("/v1/cnaps/102100099996")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.cnaps").value("102100099996"))
                .andExpect(jsonPath("$.data.bank_code").value("102"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat((String) JsonPath.read(cnapsBody, "$.data.bank.name_local"))
                .isEqualTo("中国工商银行股份有限公司");
    }

    // ── Banks ───────────────────────────────────────────────────────────────

    @Test
    void banksListIsCursorPaginated() throws Exception {
        String firstPage = mockMvc.perform(get("/v1/banks")
                        .param("limit", "2")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].id", startsWith("inst_")))
                .andExpect(jsonPath("$.data[0].identifiers").isArray())
                .andExpect(jsonPath("$.meta.next_cursor").isNotEmpty())
                .andReturn().getResponse().getContentAsString();

        String cursor = JsonPath.read(firstPage, "$.meta.next_cursor");
        String secondPage = mockMvc.perform(get("/v1/banks")
                        .param("limit", "2")
                        .param("cursor", cursor)
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andReturn().getResponse().getContentAsString();

        String firstId = JsonPath.read(firstPage, "$.data[0].id");
        String secondId = JsonPath.read(secondPage, "$.data[0].id");
        assertThat(secondId).isNotEqualTo(firstId);
    }

    @Test
    void banksListFiltersByCountry() throws Exception {
        mockMvc.perform(get("/v1/banks")
                        .param("country", "US")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].short_name").value("JPMorgan Chase"));
    }

    @Test
    void banksSearchMatchesNames() throws Exception {
        mockMvc.perform(get("/v1/banks/search")
                        .param("q", "Chase")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].short_name").value("JPMorgan Chase"));
    }

    @Test
    void bankDetailAndBranches() throws Exception {
        String publicId = "inst_" + icbcId;
        mockMvc.perform(get("/v1/banks/" + publicId).header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(publicId))
                .andExpect(jsonPath("$.data.name_en").value("Industrial and Commercial Bank of China"))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.identifiers", hasSize(2)))
                .andExpect(jsonPath("$.data.branch_count").value(2));

        mockMvc.perform(get("/v1/banks/" + publicId + "/branches")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].id", startsWith("br_")))
                .andExpect(jsonPath("$.data[0].city").value("Beijing"));
    }

    @Test
    void bankDetailBySlug() throws Exception {
        mockMvc.perform(get("/v1/banks/by-slug/icbc").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("inst_" + icbcId))
                .andExpect(jsonPath("$.data.name_en").value("Industrial and Commercial Bank of China"))
                .andExpect(jsonPath("$.data.branch_count").value(2));

        mockMvc.perform(get("/v1/banks/by-slug/no-such-bank").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void bankBranchesCarryNationalBranchCode() throws Exception {
        String commbankBody = mockMvc.perform(get("/v1/banks/by-slug/commonwealth-bank")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String commbankId = JsonPath.read(commbankBody, "$.data.id");

        mockMvc.perform(get("/v1/banks/" + commbankId + "/branches")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].code").value("062001"));
    }

    @Test
    void bankBranchesFilterByQueryAndCity() throws Exception {
        String publicId = "inst_" + icbcId;
        mockMvc.perform(get("/v1/banks/" + publicId + "/branches")
                        .param("q", "Shanghai")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].city").value("Shanghai"));

        mockMvc.perform(get("/v1/banks/" + publicId + "/branches")
                        .param("q", "上海")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].city").value("Shanghai"));

        mockMvc.perform(get("/v1/banks/" + publicId + "/branches")
                        .param("city", "Beijing")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].city").value("Beijing"));
    }

    @Test
    void bankNotFoundUsesEnvelope() throws Exception {
        mockMvc.perform(get("/v1/banks/inst_999999").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));

        mockMvc.perform(get("/v1/banks/not-a-valid-id").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound());
    }

    // ── Countries ───────────────────────────────────────────────────────────

    @Test
    void countriesListAndDetail() throws Exception {
        mockMvc.perform(get("/v1/countries").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].country_code", hasItems("CN", "DE", "US", "GB", "AU", "IN")));

        mockMvc.perform(get("/v1/countries/DE").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.country_code").value("DE"))
                .andExpect(jsonPath("$.data.iso3").value("DEU"))
                .andExpect(jsonPath("$.data.iban_supported").value(true));

        mockMvc.perform(get("/v1/countries/DEU").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.country_code").value("DE"));
    }

    @Test
    void ibanFormatEndpoint() throws Exception {
        mockMvc.perform(get("/v1/countries/DE/iban-format").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.country_code").value("DE"))
                .andExpect(jsonPath("$.data.iban_length").value(22))
                .andExpect(jsonPath("$.data.structure").value("DEkk BBBB BBBB BBBB BBBB BB"))
                .andExpect(jsonPath("$.data.bank_identifier_position.start").value(5))
                .andExpect(jsonPath("$.data.bank_identifier_position.length").value(8))
                .andExpect(jsonPath("$.data.account_number_position.start").value(13))
                .andExpect(jsonPath("$.data.example").value("DE89370400440532013000"));

        mockMvc.perform(get("/v1/countries/US/iban-format").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error.code").value("IBAN_UNSUPPORTED_COUNTRY"));
    }

    // ── Lookup ──────────────────────────────────────────────────────────────

    @Test
    void lookupResolvesDetectedType() throws Exception {
        mockMvc.perform(get("/v1/lookup")
                        .param("q", "ICBKCNBJ")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.query").value("ICBKCNBJ"))
                .andExpect(jsonPath("$.data.detected_type").value("SWIFT"))
                .andExpect(jsonPath("$.data.resolved").value(true))
                .andExpect(jsonPath("$.data.identifier.type").value("SWIFT"))
                .andExpect(jsonPath("$.data.identifier.bank.id", startsWith("inst_")));
    }

    @Test
    void lookupReturnsSuggestionsWhenUnresolved() throws Exception {
        mockMvc.perform(get("/v1/lookup")
                        .param("q", "ICBK")
                        .header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.detected_type").value("UNKNOWN"))
                .andExpect(jsonPath("$.data.resolved").value(false))
                .andExpect(jsonPath("$.data.suggestions[0].type").value("SWIFT"))
                .andExpect(jsonPath("$.data.suggestions[0].value").value("ICBKCNBJ"))
                .andExpect(jsonPath("$.data.suggestions[0].name").value("Industrial and Commercial Bank of China"));
    }

    // ── Error handling, limits and quota ────────────────────────────────────

    @Test
    void unknownPathReturnsNotFoundEnvelope() throws Exception {
        mockMvc.perform(get("/v1/unknown-endpoint").header(HttpHeaders.AUTHORIZATION, bearer(enterpriseKey)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.request_id", startsWith("req_")));
    }

    @Test
    void rateLimitReturns429AfterFreePlanBurst() throws Exception {
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(get("/v1/countries").header(HttpHeaders.AUTHORIZATION, bearer(freeKey)))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(get("/v1/countries").header(HttpHeaders.AUTHORIZATION, bearer(freeKey)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.error.code").value("RATE_LIMITED"));
    }

    @Test
    void quotaExceededReturns402() throws Exception {
        ApiKey key = apiKeyRepository.findByKeyHash(ApiKeyService.hash(quotaKey)).orElseThrow();
        String month = ZonedDateTime.now(ZoneOffset.UTC).format(DateTimeFormatter.ofPattern("yyyyMM"));
        redis.opsForValue().set("quota:" + key.getId() + ":" + month, "100");

        mockMvc.perform(get("/v1/countries").header(HttpHeaders.AUTHORIZATION, bearer(quotaKey)))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.error.code").value("QUOTA_EXCEEDED"));
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    private static String bearer(String key) {
        return "Bearer " + key;
    }

    private Country saveCountry(String iso2, String iso3, String name, boolean ibanSupported) {
        Country country = countryRepository.findByIso2(iso2).orElseGet(Country::new);
        country.setIso2(iso2);
        country.setIso3(iso3);
        country.setNameEn(name);
        country.setIbanSupported(ibanSupported);
        return countryRepository.save(country);
    }

    private FinancialInstitution saveInstitution(String legalName, String nameEn, String nameLocal,
                                                 String shortName, Country country, String website) {
        FinancialInstitution institution = new FinancialInstitution();
        institution.setLegalName(legalName);
        institution.setNameEn(nameEn);
        institution.setNameLocal(nameLocal);
        institution.setShortName(shortName);
        institution.setCountryId(country.getId());
        institution.setInstitutionType(InstitutionType.BANK);
        institution.setWebsite(website);
        return institutionRepository.save(institution);
    }

    private void saveIdentifier(Long institutionId, Long branchId, IdentifierType type, String value, Country country) {
        BankIdentifier identifier = new BankIdentifier();
        identifier.setInstitutionId(institutionId);
        identifier.setBranchId(branchId);
        identifier.setIdentifierType(type);
        identifier.setIdentifierValue(value);
        identifier.setCountryCode(country.getIso2());
        identifierRepository.save(identifier);
    }

    private void saveSwiftDirectoryRow(String swiftCode, String bankName, String city, String countryCode) {
        BankSwiftCodeDirectory row = new BankSwiftCodeDirectory();
        row.setSwiftCode(swiftCode);
        row.setBankName(bankName);
        row.setCity(city);
        row.setCountryCode(countryCode);
        swiftDirectoryRepository.save(row);
    }

    private void saveBlzDirectoryRow(String blz, String bankName, String city, String postalCode,
                                     String bic, String countryCode) {
        BankBlzDirectory row = new BankBlzDirectory();
        row.setBlz(blz);
        row.setBankName(bankName);
        row.setCity(city);
        row.setPostalCode(postalCode);
        row.setBic(bic);
        row.setCountryCode(countryCode);
        blzDirectoryRepository.save(row);
    }

    private void saveIbanBankCodeMap(String countryCode, String bankCode, String swiftCode) {
        IbanBankCodeMap row = new IbanBankCodeMap();
        row.setCountryCode(countryCode);
        row.setBankCode(bankCode);
        row.setSwiftCode(swiftCode);
        ibanBankCodeMapRepository.save(row);
    }

    private void saveRoutingDirectoryRow(String routingNumber, String bankName, String city, String state) {
        BankRoutingDirectory row = new BankRoutingDirectory();
        row.setRoutingNumber(routingNumber);
        row.setBankName(bankName);
        row.setCity(city);
        row.setState(state);
        row.setChecksumValid(true);
        routingDirectoryRepository.save(row);
    }

    private void saveBinDirectoryRow(String bin, String brand, String type, String categories, String issuer,
                                     String country, String countryIso2) {
        BankBinDirectory row = new BankBinDirectory();
        row.setBin(bin);
        row.setBrand(brand);
        row.setType(type);
        row.setCategories(categories);
        row.setIssuer(issuer);
        row.setCountry(country);
        row.setCountryIso2(countryIso2);
        row.setEu(false);
        row.setEea(false);
        row.setSepa(false);
        row.setValid(true);
        binDirectoryRepository.save(row);
    }
}
